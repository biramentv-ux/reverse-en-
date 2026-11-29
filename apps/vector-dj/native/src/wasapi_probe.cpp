#ifdef _WIN32
#define NOMINMAX
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <vector_audio/wasapi_backend.hpp>
#include <vector_audio/realtime_mixer.hpp>
#include <vector_audio/wav_stereo_reader.hpp>
#include <vector_audio/native_transport_commands.hpp>
#include <vector_audio/scratch_reader.hpp>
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
class WavSource final : public NativeTimelineActions {
public:
  WavSource(std::uint32_t rate,const std::array<std::filesystem::path,4>& files)
      :mixer_(rate),rate_(rate){
    mixer_.set_master_gain(.55f);
    mixer_.set_crossfader(0.0f);
    for(std::size_t i=0;i<files.size();++i)if(!files[i].empty()){
      readers_[i]=std::make_unique<StereoWavReader>(files[i],rate_);
      scratch_[i]=std::make_unique<DiskScratchReader>(*readers_[i]);
      mixer_.set_enabled(i,true);
      loaded_flags_[i]=true;
      desired_playing_[i]=true;
      if(readers_[i]->total_frames()>longest_frames_)
        longest_frames_=readers_[i]->total_frames();
      ++loaded_;
    }
    if(!loaded_)throw std::invalid_argument("No WAV decks selected");
    commands_=std::make_unique<NativeTransportCommands>(mixer_,loaded_flags_,running_,this);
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
  // Transport is invoked only by poll_commands in the non-realtime producer.
  void set_playing(std::size_t d,bool playing) override{
    desired_playing_[d]=playing;
    if(!pending_[d].active)mixer_.set_enabled(d,playing);
  }
  bool seek_ms(std::size_t d,std::uint64_t ms) override{
    if(!readers_[d])return false;
    const auto frame=ms*rate_/1000;
    if(frame>=readers_[d]->total_frames())return false;
    if(loop_end_[d]&&(frame<loop_start_[d]||frame>=loop_end_[d]))loop_end_[d]=0;
    scratch_active_[d]=false;
    return schedule_seek(d,frame);
  }
  bool loop_ms(std::size_t d,std::uint64_t start_ms,std::uint64_t end_ms) override{
    if(!readers_[d]||scratch_active_[d])return false;
    if(start_ms==0&&end_ms==0){loop_end_[d]=0;return true;}
    const auto start=start_ms*rate_/1000;
    const auto end=end_ms*rate_/1000;
    if(start>=end||end>readers_[d]->total_frames()||end-start<256)return false;
    loop_start_[d]=start;loop_end_[d]=end;
    return schedule_seek(d,start);
  }
  bool jog_ms(std::size_t d,std::int64_t delta_ms) override{
    if(!readers_[d]||scratch_active_[d]||delta_ms==0||delta_ms<-500||delta_ms>500)return false;
    const auto buffered=static_cast<std::uint64_t>(mixer_.buffered(d));
    const auto cursor=pending_[d].active?pending_[d].frame:
      readers_[d]->frames_read()>buffered?readers_[d]->frames_read()-buffered:0;
    const auto limit=static_cast<std::int64_t>(readers_[d]->total_frames()-1);
    const auto shift=delta_ms*static_cast<std::int64_t>(rate_)/1000;
    const auto target=static_cast<std::uint64_t>(std::clamp(
      static_cast<std::int64_t>(cursor)+shift,static_cast<std::int64_t>(0),limit));
    if(loop_end_[d]&&(target<loop_start_[d]||target>=loop_end_[d]))loop_end_[d]=0;
    return schedule_seek(d,target);
  }
  bool scratch_rate(std::size_t d,double speed,bool active) override{
    if(!readers_[d]||!std::isfinite(speed)||speed<-4.0||speed>4.0)return false;
    if(!active&&!scratch_active_[d])return true;
    // Rate-only updates never force a Seek or erase the audio producer's FIFO.
    // They take effect after at most the bounded scratch queue (~11ms).
    if(active&&scratch_active_[d]&&!pending_[d].active){
      scratch_[d]->set_speed(speed);
      return true;
    }
    const auto buffered=static_cast<double>(mixer_.buffered(d));
    const auto current=scratch_active_[d]?
      scratch_[d]->frame_position()-buffered*scratch_[d]->speed():
      static_cast<double>(readers_[d]->frames_read())-buffered;
    const auto frame=static_cast<std::uint64_t>(std::clamp(
      current,0.0,static_cast<double>(readers_[d]->total_frames()-1)));
    if(active){
      scratch_active_[d]=true;
      scratch_[d]->set(static_cast<double>(frame),speed);
      loop_end_[d]=0;
    }else scratch_active_[d]=false;
    return schedule_seek(d,frame);
  }
  bool scratch_at_ms(std::size_t d,std::uint64_t ms,double speed) override{
    if(!readers_[d]||ms>3600000||!std::isfinite(speed)||speed<-2||speed>2)
      return false;
    const std::uint64_t frame=ms*rate_/1000;
    if(frame>=readers_[d]->total_frames())return false;
    if(scratch_active_[d]&&!pending_[d].active){
      const double current=scratch_[d]->frame_position()-
        static_cast<double>(mixer_.buffered(d))*scratch_[d]->speed();
      // Locked original-timecode frames are quantized to 56ms. Only a drift
      // beyond ~120ms forces a FIFO flush; normal velocity does not.
      if(std::abs(current-static_cast<double>(frame))<static_cast<double>(rate_)*.12){
        scratch_[d]->set_speed(speed);
        return true;
      }
    }
    scratch_active_[d]=true;loop_end_[d]=0;
    scratch_[d]->set(static_cast<double>(frame),speed);
    return schedule_seek(d,frame);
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
  struct PendingSeek final{
    bool active{false};
    std::uint64_t token{0},frame{0};
  };
  bool schedule_seek(std::size_t d,std::uint64_t frame){
    if(!readers_[d]||frame>=readers_[d]->total_frames())return false;
    mixer_.set_enabled(d,false);
    const auto token=mixer_.request_flush(d);
    pending_[d]=PendingSeek{true,token,frame};
    return true;
  }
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
      if(!readers_[d])continue;
      if(pending_[d].active){
        if(!mixer_.flush_complete(d,pending_[d].token))continue;
        if(scratch_active_[d])
          scratch_[d]->set(static_cast<double>(pending_[d].frame),scratch_[d]->speed());
        else readers_[d]->seek_frame(pending_[d].frame);
        eof_[d]=false;pending_[d].active=false;
        mixer_.set_enabled(d,desired_playing_[d]);
      }
      if(eof_[d])continue;
      // Avoid hundreds of milliseconds of stale speed in DVS scratch.
      // The target queue is <= 512 pre-rendered frames (~10.7ms at 48k).
      const auto queued=mixer_.buffered(d);
      if(scratch_active_[d]?queued>512:queued>RealtimeMixer::fifo_frames-256)
        continue;
      if(scratch_active_[d]){
        std::array<StereoFrame,256> samples{};
        const auto count=scratch_[d]->read(samples.data(),samples.size());
        if(count&&mixer_.enqueue(d,samples.data(),count)!=count)
          throw std::runtime_error("Scratch audio FIFO overrun");
        if(count<samples.size())eof_[d]=true;
        continue;
      }
      if(loop_end_[d]&&readers_[d]->frames_read()>=loop_end_[d])
        readers_[d]->seek_frame(loop_start_[d]);
      std::uint64_t remaining=readers_[d]->total_frames()-readers_[d]->frames_read();
      if(loop_end_[d])remaining=(std::min)(remaining,loop_end_[d]-readers_[d]->frames_read());
      if(remaining==0){eof_[d]=true;continue;}
      const auto frames_requested=static_cast<std::size_t>((std::min)(remaining,static_cast<std::uint64_t>(256)));
      std::array<StereoFrame,256> frames{};
      const auto count=readers_[d]->read(frames.data(),frames_requested);
      if(count==0){eof_[d]=true;continue;}
      if(mixer_.enqueue(d,frames.data(),count)!=count)
        throw std::runtime_error("Unexpected native audio FIFO overrun");
      if(!loop_end_[d]&&readers_[d]->frames_read()==readers_[d]->total_frames())eof_[d]=true;
    }
  }
  RealtimeMixer mixer_;
  std::uint32_t rate_;
  std::array<std::unique_ptr<StereoWavReader>,4> readers_{};
  std::array<std::unique_ptr<DiskScratchReader>,4> scratch_{};
  std::array<bool,4> scratch_active_{};
  std::array<bool,4> eof_{};
  std::array<bool,4> loaded_flags_{};
  std::array<bool,4> desired_playing_{};
  std::array<PendingSeek,4> pending_{};
  std::array<std::uint64_t,4> loop_start_{},loop_end_{};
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
  std::wstring endpoint_id;
  std::array<std::filesystem::path,4> files{};
  std::array<bool,4> seen{};
  bool wav=false;
  try{
    if(argc==2&&std::wstring(argv[1])==L"--list-endpoints"){
      const auto endpoints=list_wasapi_endpoints();
      const auto utf8=[](const std::wstring& wide){
        if(wide.empty())return std::string{};
        const int count=WideCharToMultiByte(CP_UTF8,WC_ERR_INVALID_CHARS,
          wide.data(),static_cast<int>(wide.size()),nullptr,0,nullptr,nullptr);
        if(count<=0)throw std::runtime_error("Cannot encode WASAPI endpoint as UTF-8");
        std::string bytes(static_cast<std::size_t>(count),'\0');
        if(WideCharToMultiByte(CP_UTF8,WC_ERR_INVALID_CHARS,wide.data(),
           static_cast<int>(wide.size()),bytes.data(),count,nullptr,nullptr)!=count)
          throw std::runtime_error("WASAPI UTF-8 conversion failed");
        return bytes;
      };
      const auto quote=[](const std::string& text){
        static constexpr char digits[]="0123456789abcdef";
        std::string out="\"";
        for(const unsigned char c:text){
          if(c=='"'||c=='\\'){out+='\\';out+=static_cast<char>(c);}
          else if(c<32){
            out+="\\u00";out+=digits[c>>4];out+=digits[c&15];
          }else out+=static_cast<char>(c);
        }
        return out+"\"";
      };
      std::cout<<"{\"format\":\"vector-wasapi-endpoints-v1\",\"outputs\":[";
      for(std::size_t i=0;i<endpoints.size();++i){
        if(i)std::cout<<",";
        std::cout<<"{\"id\":"<<quote(utf8(endpoints[i].id))
          <<",\"name\":"<<quote(utf8(endpoints[i].name))<<"}";
      }
      std::cout<<"]}\n";
      return 0;
    }
    for(int i=1;i<argc;++i){
      const std::wstring a=argv[i];
      if(a==L"--help"){
        std::cout<<"VECTOR Native Mixer + WASAPI (Windows desktop)\n"
          <<"--list-endpoints (list active Windows playback devices; no audio starts)\n"
          <<"--endpoint-id=<WASAPI device ID> (exact output; default is system output)\n"
          <<"--shared | --exclusive  --seconds=1..3600  --rate=48000  --buffer=256\n"
          <<"--deck-a=full.wav [--deck-b=full.wav --deck-c=full.wav --deck-d=full.wav]\n"
          <<"Electron stdin: SEEK A 10000 | LOOP A 1000 5000 | LOOP A OFF | JOG A -50\n"
          <<"SCRATCH A -1.00 | SCRATCH A 0.50 | SCRATCH A OFF (non-RT varispeed)\n"
          <<"ABS A 1456 -1.00 (independent VECTOR-ABS control media only)\n"
          <<"Requires 2-channel PCM16/float32 WAV matching output rate. No resampling.\n"
          <<"Without any WAV decks, plays an opt-in quiet synthetic 440Hz tone.\n"
          <<"Reports CPU processing, not physical round-trip or driver-certified xruns.\n";
        return 0;
      }
      if(a==L"--shared")mode=WasapiMode::shared;
      else if(a==L"--exclusive")mode=WasapiMode::exclusive;
      else if(a.rfind(L"--endpoint-id=",0)==0){
        endpoint_id=a.substr(14);
        if(endpoint_id.empty()||endpoint_id.size()>1024)
          throw std::invalid_argument("WASAPI output endpoint ID is missing or oversized");
      }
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
      wav?wave->running_flag():nullptr,endpoint_id);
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
