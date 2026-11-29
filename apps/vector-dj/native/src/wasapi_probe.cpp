#ifdef _WIN32
#define NOMINMAX
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <vector_audio/wasapi_backend.hpp>
#include <vector_audio/realtime_mixer.hpp>
#include <vector_audio/wav_stereo_reader.hpp>
#include <vector_audio/native_transport_commands.hpp>
#include <array>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <iostream>
#include <filesystem>
#include <algorithm>
#include <limits>
#include <memory>
#include <stdexcept>
#include <string>
#include <string_view>
#include <thread>
using namespace vector_audio;
namespace {
// The producer runs on a NON-realtime thread. It fills an SPSC ring with
// a quiet, synthetic 440Hz signal; only RealtimeMixer::render is called by
// the WASAPI callback thread. This demonstrates the complete native DSP
// path but DOES NOT connect Electron's real song decks to the native engine.
class ToneSource final {
public:
  explicit ToneSource(std::uint32_t rate):mixer_(rate),rate_(rate){
    mixer_.set_crossfader(-1.0f);
    mixer_.set_enabled(0,true);
  }
  ToneSource(const ToneSource&)=delete;
  ToneSource& operator=(const ToneSource&)=delete;
  ~ToneSource(){
    keep_running_.store(false,std::memory_order_release);
    if(feeder_.joinable())feeder_.join();
  }
  void start_feeder(){
    // Prime 8192 frames to prevent an expected initial source underrun.
    for(int i=0;i<32;++i)feed_once();
    feeder_=std::thread([this]{
      while(keep_running_.load(std::memory_order_acquire)){
        if(mixer_.buffered(0)<=RealtimeMixer::fifo_frames-256)feed_once();
        else std::this_thread::sleep_for(std::chrono::milliseconds(1));
      }
    });
  }
  bool render(StereoFrame* destination,std::size_t count)noexcept{
    return mixer_.render(destination,nullptr,count);
  }
  [[nodiscard]] std::uint64_t underruns()const noexcept{return mixer_.underruns(0);}
private:
  void feed_once()noexcept{
    std::array<StereoFrame,256> chunk{};
    for(auto& sample:chunk){
      const auto value=static_cast<float>(0.025*std::sin(phase_*6.283185307179586));
      sample={value,value};
      phase_+=440.0/static_cast<double>(rate_);
      if(phase_>=1.0)phase_-=1.0;
    }
    mixer_.enqueue(0,chunk.data(),chunk.size());
  }
  RealtimeMixer mixer_;
  std::uint32_t rate_;
  double phase_{0};
  std::atomic<bool> keep_running_{true};
  std::thread feeder_;
};
// Real local file playback: file parsing/decoding only on a non-RT worker.
// The WASAPI render thread only reads fixed-capacity deck queues.
class WavSource final {
public:
  WavSource(std::uint32_t rate,const std::array<std::filesystem::path,4>& files)
      :mixer_(rate),rate_(rate){
    mixer_.set_master_gain(.55f);
    mixer_.set_crossfader(0.0f);
    for(std::size_t i=0;i<files.size();++i)if(!files[i].empty()){
      readers_[i]=std::make_unique<StereoWavReader>(files[i],rate_);
      mixer_.set_enabled(i,true);
      loaded_flags_[i]=true;
      if(readers_[i]->total_frames()>longest_frames_)
        longest_frames_=readers_[i]->total_frames();
      ++loaded_;
    }
    if(!loaded_)throw std::invalid_argument("No WAV decks selected");
    commands_=std::make_unique<NativeTransportCommands>(mixer_,loaded_flags_,running_);
  }
  WavSource(const WavSource&)=delete;WavSource& operator=(const WavSource&)=delete;
  ~WavSource(){
    running_.store(false,std::memory_order_release);
    if(worker_.joinable())worker_.join();
  }
  void start_feeder(){
    // Prime the fixed queues before opening WASAPI; this is non-RT I/O.
    for(int i=0;i<32;++i)feed_once();
    worker_=std::thread([this]{
      while(running_.load(std::memory_order_acquire)){
        try{poll_commands();if(running_.load(std::memory_order_acquire))feed_once();}
        catch(...){read_failed_.store(true,std::memory_order_release);break;}
        std::this_thread::sleep_for(std::chrono::milliseconds(1));
      }
    });
  }
  bool render(StereoFrame* out,std::size_t frames)noexcept{
    return mixer_.render(out,nullptr,frames);
  }
  [[nodiscard]] std::uint64_t underruns()const noexcept{
    std::uint64_t total=0;
    for(std::size_t d=0;d<4;++d)total+=mixer_.underruns(d);
    return total;
  }
  [[nodiscard]] std::uint64_t clipped_frames()const noexcept{return mixer_.clipped_frames();}
  [[nodiscard]] const std::atomic<bool>* running_flag()const noexcept{return &running_;}
  [[nodiscard]] std::uint64_t invalid_commands()const noexcept{return invalid_commands_.load(std::memory_order_relaxed);}
  [[nodiscard]] std::size_t deck_count()const noexcept{return loaded_;}
  [[nodiscard]] bool read_failed()const noexcept{return read_failed_.load(std::memory_order_acquire);}
  [[nodiscard]] std::uint32_t max_runtime_seconds()const noexcept{
    const auto seconds=(longest_frames_+rate_-1)/rate_+2;
    return static_cast<std::uint32_t>(std::min<std::uint64_t>(3600,seconds));
  }
private:
  // Windows anonymous pipe from Electron child.stdin: bounded nonblocking
  // ReadFile after PeekNamedPipe. Never touches the render callback.
  void poll_commands(){
    const HANDLE input=GetStdHandle(STD_INPUT_HANDLE);
    if(input==nullptr||input==INVALID_HANDLE_VALUE)return;
    DWORD available=0;
    if(!PeekNamedPipe(input,nullptr,0,nullptr,&available,nullptr)||!available)return;
    char bytes[128]{};
    DWORD count=0;
    if(!ReadFile(input,bytes,(std::min)(available,static_cast<DWORD>(sizeof(bytes))),&count,nullptr))return;
    for(DWORD i=0;i<count;++i){
      const char ch=bytes[i];
      if(ch=='\n'){
        if(dropping_line_){++invalid_commands_;dropping_line_=false;}
        else if(!commands_->handle(command_line_))++invalid_commands_;
        command_line_.clear();
      }else if(!dropping_line_&&command_line_.size()<80){
        command_line_.push_back(ch);
      }else{
        dropping_line_=true;
      }
    }
  }
  void feed_once(){
    for(std::size_t d=0;d<4;++d){
      if(!readers_[d]||eof_[d]||mixer_.buffered(d)>RealtimeMixer::fifo_frames-256)continue;
      std::array<StereoFrame,256> frames{};
      const auto count=readers_[d]->read(frames.data(),256);
      if(count==0){eof_[d]=true;continue;}
      if(mixer_.enqueue(d,frames.data(),count)!=count)
        throw std::runtime_error("Unexpected native audio FIFO overrun");
      if(readers_[d]->frames_read()==readers_[d]->total_frames())eof_[d]=true;
    }
  }
  RealtimeMixer mixer_;
  std::uint32_t rate_;
  std::array<std::unique_ptr<StereoWavReader>,4> readers_{};
  std::array<bool,4> eof_{};
  std::array<bool,4> loaded_flags_{};
  std::unique_ptr<NativeTransportCommands> commands_;
  std::string command_line_;
  bool dropping_line_{false};
  std::atomic<std::uint64_t> invalid_commands_{0};
  std::size_t loaded_{0};
  std::uint64_t longest_frames_{0};
  std::atomic<bool> running_{true},read_failed_{false};
  std::thread worker_;
};
void render_wav_decks(StereoFrame* out,std::size_t count,void* context)noexcept{
  auto& source=*static_cast<WavSource*>(context);
  if(!source.render(out,count))
    for(std::size_t i=0;i<count;++i)out[i]={};
}
void render_synthetic_deck(StereoFrame* out,std::size_t count,void* context)noexcept{
  auto& source=*static_cast<ToneSource*>(context);
  if(!source.render(out,count))for(std::size_t i=0;i<count;++i)out[i]={};
}
std::uint32_t number(const std::wstring& token,const std::wstring& prefix){
  if(token.rfind(prefix,0)!=0)throw std::invalid_argument("Unexpected argument");
  const auto digits=token.substr(prefix.length());
  if(digits.empty())throw std::invalid_argument("Empty numeric argument");
  for(const wchar_t c:digits)if(c<L'0'||c>L'9')throw std::invalid_argument("Invalid numeric argument");
  const auto parsed=std::stoull(digits);
  if(parsed>1000000)throw std::invalid_argument("Numeric argument exceeds limit");
  return static_cast<std::uint32_t>(parsed);
}
}
int wmain(int argc,wchar_t** argv){
  if(argc==1){
    std::cerr<<"No audio starts without explicit arguments. Use --help.\n";return 2;
  }
  AudioSpec spec{48000,256};
  WasapiMode mode=WasapiMode::shared;
  std::uint32_t seconds=0;
  std::array<std::filesystem::path,4> files{};
  std::array<bool,4> seen{};
  bool wav=false;
  try{
    for(int i=1;i<argc;++i){
      const std::wstring a=argv[i];
      if(a==L"--help"){
        std::cout<<"VECTOR Native Mixer + WASAPI (Windows desktop)\n"
          <<"--shared | --exclusive  --seconds=1..3600  --rate=48000  --buffer=256\n"
          <<"--deck-a=full.wav [--deck-b=full.wav --deck-c=full.wav --deck-d=full.wav]\n"
          <<"Requires 2-channel PCM16/float32 WAV matching output rate. No resampling.\n"
          <<"Without any WAV decks, plays an opt-in quiet synthetic 440Hz tone.\n"
          <<"Reports CPU processing, not physical round-trip or driver-certified xruns.\n";
        return 0;
      }
      if(a==L"--shared")mode=WasapiMode::shared;
      else if(a==L"--exclusive")mode=WasapiMode::exclusive;
      else if(a.rfind(L"--seconds=",0)==0)seconds=number(a,L"--seconds=");
      else if(a.rfind(L"--rate=",0)==0)spec.sample_rate=number(a,L"--rate=");
      else if(a.rfind(L"--buffer=",0)==0)spec.frames_per_buffer=number(a,L"--buffer=");
      else if(a.rfind(L"--deck-",0)==0&&a.size()>9&&a[8]==L'='&&a[7]>=L'a'&&a[7]<=L'd'){
        const auto deck=static_cast<std::size_t>(a[7]-L'a');
        if(seen[deck])throw std::invalid_argument("Duplicate native deck");
        if(a.size()>32768)throw std::invalid_argument("WAV file path exceeds limit");
        files[deck]=std::filesystem::path(a.substr(9));
        if(files[deck].empty()||!files[deck].is_absolute())
          throw std::invalid_argument("Native WAV deck needs an absolute file path");
        seen[deck]=true;wav=true;
      }else throw std::invalid_argument("Unknown command-line argument");
    }
    if(seconds<1||seconds>3600)throw std::invalid_argument("Specify --seconds=1..3600 explicitly");
    std::unique_ptr<ToneSource> tone;
    std::unique_ptr<WavSource> wave;
    RenderFn callback=nullptr;
    void* context=nullptr;
    if(wav){
      wave=std::make_unique<WavSource>(spec.sample_rate,files);
      seconds=std::min(seconds,wave->max_runtime_seconds());
      wave->start_feeder();
      callback=&render_wav_decks;context=wave.get();
    }else{
      tone=std::make_unique<ToneSource>(spec.sample_rate);
      tone->start_feeder();
      callback=&render_synthetic_deck;context=tone.get();
    }
    const auto stats=run_wasapi(spec,mode,seconds,callback,context,
      wav?wave->running_flag():nullptr);
    const auto fifo_underruns=wav?wave->underruns():tone->underruns();
    const auto read_failed=wav&&wave->read_failed();
    std::cout<<"{\"backend\":\"wasapi\",\"dsp\":\"native-four-deck-mixer\",\"source\":\""
      <<(wav?"user-selected-wav":"synthetic-tone")
      <<"\",\"decks_loaded\":"<<(wav?wave->deck_count():1)
      <<",\"mode\":\""<<(mode==WasapiMode::shared?"shared":"exclusive")
      <<"\",\"sample_rate\":"<<stats.sample_rate
      <<",\"requested_buffer_frames\":"<<stats.requested_buffer_frames
      <<",\"actual_endpoint_buffer_frames\":"<<stats.actual_endpoint_buffer_frames
      <<",\"frames_rendered\":"<<stats.frames_rendered
      <<",\"native_input_fifo_underruns\":"<<fifo_underruns
      <<",\"native_clipped_frames\":"<<(wav?wave->clipped_frames():0)
      <<",\"invalid_transport_commands\":"<<(wav?wave->invalid_commands():0)
      <<",\"read_error\":"<<(read_failed?"true":"false")
      <<",\"driver_reported_stream_latency_us\":"<<stats.reported_stream_latency_us
      <<",\"callback_cpu_p95_us\":"<<stats.cpu_p95_us
      <<",\"callback_cpu_p99_us\":"<<stats.cpu_p99_us
      <<",\"callback_cpu_max_us\":"<<stats.cpu_max_us
      <<",\"callback_deadline_overruns\":"<<stats.callback_deadline_overruns
      <<",\"suspected_late_events\":"<<stats.observed_late_events
      <<",\"event_timeouts\":"<<stats.event_timeouts
      <<",\"physical_loopback_verified\":false,\"driver_xruns_verified\":false}\n";
    return read_failed?3:0;
  }catch(const std::exception& error){
    std::cerr<<"WASAPI desktop playback failed: "<<error.what()<<"\n";
    return 2;
  }
}
#endif
