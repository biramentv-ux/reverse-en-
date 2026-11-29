#ifdef _WIN32
#include <vector_audio/wasapi_backend.hpp>
#include <vector_audio/realtime_mixer.hpp>
#include <array>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <iostream>
#include <memory>
#include <stdexcept>
#include <string>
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
void render_synthetic_deck(StereoFrame* out,std::size_t count,void* context)noexcept{
  auto& source=*static_cast<ToneSource*>(context);
  if(!source.render(out,count))for(std::size_t i=0;i<count;++i)out[i]={};
}
std::uint32_t number(const std::string& token,const std::string& prefix){
  if(token.rfind(prefix,0)!=0)throw std::invalid_argument("Unexpected argument");
  const auto digits=token.substr(prefix.length());
  if(digits.empty())throw std::invalid_argument("Empty numeric argument");
  for(const char c:digits)if(c<'0'||c>'9')throw std::invalid_argument("Invalid numeric argument");
  const auto parsed=std::stoull(digits);
  if(parsed>1000000)throw std::invalid_argument("Numeric argument exceeds limit");
  return static_cast<std::uint32_t>(parsed);
}
}
int main(int argc,char** argv){
  if(argc==1){
    std::cerr<<"No audio is started without explicit arguments. Use --help.\n";return 2;
  }
  AudioSpec spec{48000,256};
  WasapiMode mode=WasapiMode::shared;
  std::uint32_t seconds=0;
  try{
    for(int i=1;i<argc;++i){
      const std::string a=argv[i];
      if(a=="--help"){
        std::cout<<"VECTOR Native Mixer + WASAPI diagnostic (Windows ONLY)\n"
          <<"--shared | --exclusive  --seconds=1..3600  --rate=48000  --buffer=256\n"
          <<"A non-RT feeder plays a quiet 440Hz test tone through the C++ DSP mixer.\n"
          <<"Reports callback CPU statistics and driver stream latency, NOT analog round-trip latency.\n";
        return 0;
      }
      if(a=="--shared")mode=WasapiMode::shared;
      else if(a=="--exclusive")mode=WasapiMode::exclusive;
      else if(a.rfind("--seconds=",0)==0)seconds=number(a,"--seconds=");
      else if(a.rfind("--rate=",0)==0)spec.sample_rate=number(a,"--rate=");
      else if(a.rfind("--buffer=",0)==0)spec.frames_per_buffer=number(a,"--buffer=");
      else throw std::invalid_argument("Unknown command-line argument");
    }
    if(seconds<1||seconds>3600)throw std::invalid_argument("Specify --seconds=1..3600 explicitly");
    auto source=std::make_unique<ToneSource>(spec.sample_rate);
    source->start_feeder();
    const auto stats=run_wasapi(spec,mode,seconds,&render_synthetic_deck,source.get());
    std::cout<<"{\"backend\":\"wasapi\",\"dsp\":\"native-four-deck-mixer\",\"mode\":\""
      <<(mode==WasapiMode::shared?"shared":"exclusive")
      <<"\",\"sample_rate\":"<<stats.sample_rate
      <<",\"requested_buffer_frames\":"<<stats.requested_buffer_frames
      <<",\"actual_endpoint_buffer_frames\":"<<stats.actual_endpoint_buffer_frames
      <<",\"frames_rendered\":"<<stats.frames_rendered
      <<",\"native_input_fifo_underruns\":"<<source->underruns()
      <<",\"driver_reported_stream_latency_us\":"<<stats.reported_stream_latency_us
      <<",\"callback_cpu_p95_us\":"<<stats.cpu_p95_us
      <<",\"callback_cpu_p99_us\":"<<stats.cpu_p99_us
      <<",\"callback_cpu_max_us\":"<<stats.cpu_max_us
      <<",\"callback_deadline_overruns\":"<<stats.callback_deadline_overruns
      <<",\"suspected_late_events\":"<<stats.observed_late_events
      <<",\"event_timeouts\":"<<stats.event_timeouts
      <<",\"physical_loopback_verified\":false,\"driver_xruns_verified\":false}\n";
    return 0;
  }catch(const std::exception& error){
    std::cerr<<"WASAPI diagnostic failed: "<<error.what()<<"\n";
    return 2;
  }
}
#endif
