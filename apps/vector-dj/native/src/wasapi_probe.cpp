#ifdef _WIN32
#include <vector_audio/wasapi_backend.hpp>
#include <cmath>
#include <cstdint>
#include <iostream>
#include <stdexcept>
#include <string>
using namespace vector_audio;
namespace {
struct Oscillator{double phase=0;std::uint32_t sample_rate=48000;};
void test_tone(StereoFrame* out,std::size_t n,void* user)noexcept{
  auto& tone=*static_cast<Oscillator*>(user);
  for(std::size_t i=0;i<n;++i){
    const auto value=static_cast<float>(0.025*std::sin(tone.phase*6.283185307179586));
    out[i]={value,value};
    tone.phase+=440.0/static_cast<double>(tone.sample_rate);
    if(tone.phase>=1)tone.phase-=1;
  }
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
        std::cout<<"VECTOR WASAPI diagnostic (Windows ONLY)\n"
          <<"--shared | --exclusive  --seconds=1..3600  --rate=48000  --buffer=256\n"
          <<"Plays a quiet 440Hz test tone. Physical device authorization is required.\n"
          <<"Reports callback CPU statistics and driver-reported stream latency, NOT analog round-trip latency.\n";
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
    Oscillator tone{0,spec.sample_rate};
    const auto stats=run_wasapi(spec,mode,seconds,&test_tone,&tone);
    std::cout<<"{\"backend\":\"wasapi\",\"mode\":\""
      <<(mode==WasapiMode::shared?"shared":"exclusive")
      <<"\",\"sample_rate\":"<<stats.sample_rate
      <<",\"requested_buffer_frames\":"<<stats.requested_buffer_frames
      <<",\"actual_endpoint_buffer_frames\":"<<stats.actual_endpoint_buffer_frames
      <<",\"frames_rendered\":"<<stats.frames_rendered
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
