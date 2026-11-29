// Operator opt-in ASIO 2.3 output callback test, NOT DJ deck parity.
// No Steinberg SDK source/headers bundled. Build only against separately
// acquired and licensed SDK, on Windows with a real vendor driver.
#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include "asiosys.h"
#include "asio.h"
#include "asiodrivers.h"
#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <chrono>
#include <thread>
#include <iostream>
#include <stdexcept>
#include <string>
namespace {
constexpr double pi=3.141592653589793;
struct TestDevice {
  std::array<ASIOBufferInfo,2> buffers{};
  std::array<ASIOChannelInfo,2> channels{};
  long frames{};
  double phase{};
  std::atomic<std::uint64_t> callback_count{0};
  std::atomic<bool> reset{false};
  void fill(long slot)noexcept {
    if(slot<0||slot>1)return;
    for(long n=0;n<frames;++n){
      const float sample=static_cast<float>(std::sin(phase)*0.025);
      phase+=2*pi*440.0/48000.0;
      if(phase>=2*pi)phase-=2*pi;
      for(int ch=0;ch<2;++ch){
        void* p=buffers[ch].buffers[slot];
        if(!p)continue;
        if(channels[ch].type==ASIOSTFloat32LSB)
          std::memcpy(static_cast<char*>(p)+n*4,&sample,4);
        else if(channels[ch].type==ASIOSTInt16LSB){
          const auto value=static_cast<std::int16_t>(std::lround(sample*32767.0f));
          std::memcpy(static_cast<char*>(p)+n*2,&value,2);
        }
      }
    }
    callback_count.fetch_add(1,std::memory_order_relaxed);
  }
};
std::atomic<TestDevice*> active{nullptr};
void bufferSwitch(long slot,ASIOBool){
 if(auto* d=active.load(std::memory_order_acquire))d->fill(slot);
}
ASIOTime* bufferSwitchTimeInfo(ASIOTime* t,long slot,ASIOBool direct){
 bufferSwitch(slot,direct);return t;
}
void rateChanged(ASIOSampleRate){
 if(auto* d=active.load(std::memory_order_acquire))d->reset.store(true);
}
long asioMessage(long selector,long value,void*,double*){
 if(selector==kAsioSelectorSupported)
  return value==kAsioEngineVersion||value==kAsioResetRequest||
         value==kAsioResyncRequest||value==kAsioLatenciesChanged;
 if(selector==kAsioEngineVersion)return 2;
 if(selector==kAsioResetRequest||selector==kAsioResyncRequest){
  if(auto* d=active.load(std::memory_order_acquire))d->reset.store(true);
  return 1;
 }
 if(selector==kAsioLatenciesChanged)return 1;
 return 0;
}
void check(ASIOError code,const char* step){
 if(code!=ASE_OK&&code!=ASE_SUCCESS)throw std::runtime_error(step);
}
}
int main(int argc,char** argv){
 bool list=false;std::string driver;int seconds=0;
 for(int i=1;i<argc;++i){
  const std::string a=argv[i];
  if(a=="--list")list=true;
  else if(a.rfind("--driver=",0)==0)driver=a.substr(9);
  else if(a.rfind("--seconds=",0)==0){
   try{seconds=std::stoi(a.substr(10));
       if(seconds<1||seconds>120||std::to_string(seconds)!=a.substr(10))throw std::invalid_argument("seconds");}
   catch(...){return 2;}
  }else return 2;
 }
 if((list&&!driver.empty())||(!list&&(driver.empty()||seconds<1))||
    (list&&seconds!=0)||driver.size()>63){
  std::cerr<<"Use --list OR --driver=EXACT_NAME --seconds=1..120\n";return 2;
 }
 try{
  AsioDrivers manager;
  std::array<std::array<char,64>,64> names{};
  std::array<char*,64> pointers{};
  for(std::size_t i=0;i<pointers.size();++i)pointers[i]=names[i].data();
  const long count=manager.getDriverNames(pointers.data(),64);
  if(list){
   for(long i=0;i<count;++i)std::cout<<names[static_cast<std::size_t>(i)].data()<<"\n";
   return 0;
  }
  bool installed=false;
  for(long i=0;i<count;++i)if(driver==names[static_cast<std::size_t>(i)].data())installed=true;
  if(!installed||!manager.loadDriver(driver.data()))throw std::runtime_error("Driver missing/busy");
  bool init=false,allocated=false,started=false;
  try{
   ASIODriverInfo info{};info.asioVersion=2;
   info.sysRef=GetConsoleWindow();
   if(!info.sysRef)info.sysRef=GetDesktopWindow();
   check(ASIOInit(&info),"init");init=true;
   long input=0,output=0;
   check(ASIOGetChannels(&input,&output),"channels");
   if(output<2)throw std::runtime_error("No stereo output");
   long minimum=0,maximum=0,preferred=0,granularity=0;
   check(ASIOGetBufferSize(&minimum,&maximum,&preferred,&granularity),"buffer");
   if(preferred<32||preferred>2048)throw std::runtime_error("Unsupported callback buffer");
   check(ASIOCanSampleRate(48000.0),"48k sample rate");
   ASIOSampleRate rate=0;
   check(ASIOGetSampleRate(&rate),"sample rate");
   if(std::abs(rate-48000.0)>.1)check(ASIOSetSampleRate(48000.0),"set rate");
   TestDevice d{};d.frames=preferred;
   for(int ch=0;ch<2;++ch){
    auto& c=d.channels[ch];
    c.channel=ch;c.isInput=ASIOFalse;
    check(ASIOGetChannelInfo(&c),"channel info");
    if(c.type!=ASIOSTFloat32LSB&&c.type!=ASIOSTInt16LSB)
     throw std::runtime_error("Only float32LSB/int16LSB");
    auto& b=d.buffers[ch];b.channelNum=ch;b.isInput=ASIOFalse;
   }
   ASIOCallbacks callbacks{};
   callbacks.bufferSwitch=&bufferSwitch;
   callbacks.bufferSwitchTimeInfo=&bufferSwitchTimeInfo;
   callbacks.sampleRateDidChange=&rateChanged;
   callbacks.asioMessage=&asioMessage;
   active.store(&d,std::memory_order_release);
   check(ASIOCreateBuffers(d.buffers.data(),2,preferred,&callbacks),"create buffers");
   allocated=true;
   check(ASIOStart(),"start");started=true;
   const auto until=std::chrono::steady_clock::now()+std::chrono::seconds(seconds);
   while(std::chrono::steady_clock::now()<until&&!d.reset.load())
    std::this_thread::sleep_for(std::chrono::milliseconds(10));
   const auto callbacksSeen=d.callback_count.load();const auto reset=d.reset.load();
   check(ASIOStop(),"stop");started=false;
   active.store(nullptr);
   check(ASIODisposeBuffers(),"dispose");allocated=false;
   check(ASIOExit(),"exit");init=false;
   std::cout<<"{\"backend\":\"asio\",\"mode\":\"test-tone\",\"callbacks\":"
    <<callbacksSeen<<",\"reset\":"<<(reset?"true":"false")
    <<",\"hardware_latency_verified\":false}\n";
   return (callbacksSeen&&!reset)?0:3;
  }catch(...){
   active.store(nullptr);
   if(started)ASIOStop();
   if(allocated)ASIODisposeBuffers();
   if(init)ASIOExit();
   throw;
  }
 }catch(const std::exception& ex){std::cerr<<"ASIO diagnostic: "<<ex.what()<<"\n";return 3;}
}
#endif
