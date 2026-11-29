#include <vector_audio/realtime_mixer.hpp>
#include <vector_audio/callback_diagnostics.hpp>
#include <vector_audio/jog_dvs.hpp>
#include <array>
#include <cmath>
#include <iostream>
#include <stdexcept>
#include <vector>
using namespace vector_audio;
#define REQUIRE(e) do{if(!(e))throw std::runtime_error("FAILED: " #e);}while(false)
static void mixer_test(){
  RealtimeMixer mixer;
  std::array<StereoFrame,256> signal{},out{},cue{};
  REQUIRE(!mixer.render(nullptr,nullptr,10));
  REQUIRE(!mixer.render(out.data(),nullptr,2049));
  REQUIRE(mixer.frames_rendered()==0);
  for(auto& s:signal)s={0.25f,0.25f};
  mixer.set_enabled(0,true);mixer.set_pfl(0,true);
  REQUIRE(mixer.enqueue(0,signal.data(),256)==256);
  REQUIRE(mixer.render(out.data(),cue.data(),256));
  REQUIRE(out[0].left>0.17f&&out[0].left<0.18f);
  REQUIRE(std::abs(cue[0].left-0.125f)<0.0001f);
  REQUIRE(mixer.underruns(0)==0&&mixer.frames_rendered()==256);
  REQUIRE(mixer.render(out.data(),cue.data(),256));
  REQUIRE(out[1].left==0&&mixer.underruns(0)==1);
  mixer.set_crossfader(1);
  mixer.enqueue(0,signal.data(),256);
  mixer.render(out.data(),cue.data(),256);
  REQUIRE(std::abs(out[0].left)<1.e-6f&&cue[0].left>0);
  mixer.set_crossfader(-1);mixer.set_gain(0,2.0f);
  mixer.enqueue(0,signal.data(),256);
  mixer.render(out.data(),nullptr,256);
  REQUIRE(out[0].left==0.5f);
  mixer.set_filter_hz(0,500);
  mixer.enqueue(0,signal.data(),256);
  mixer.render(out.data(),nullptr,256);
  REQUIRE(out[0].left>0&&out[0].left<=0.5f);
  bool threw=false;
  try{mixer.set_gain(5,1);}catch(const std::out_of_range&){threw=true;}REQUIRE(threw);
  threw=false;try{mixer.set_crossfader(2);}catch(const std::invalid_argument&){threw=true;}REQUIRE(threw);
  threw=false;try{mixer.set_filter_hz(0,96000);}catch(const std::invalid_argument&){threw=true;}REQUIRE(threw);
  mixer.set_filter_hz(0,0);mixer.set_master_gain(2);
  std::array<StereoFrame,256> loud{};for(auto& s:loud)s={1,1};
  mixer.enqueue(0,loud.data(),256);mixer.render(out.data(),nullptr,256);
  REQUIRE(out[0].left==1&&mixer.clipped_frames()>=256);
  mixer.set_enabled(0,false);mixer.render(out.data(),nullptr,256);
  REQUIRE(out[0].left==0);
  // SEEK/LOOP resets are requested on the producer, but performed solely
  // by the realtime consumer. The old buffered sample is never leaked.
  mixer.enqueue(0,loud.data(),256);
  const auto token=mixer.request_flush(0);
  REQUIRE(!mixer.flush_complete(0,token));
  mixer.render(out.data(),nullptr,64);
  REQUIRE(mixer.flush_complete(0,token));
  REQUIRE(mixer.buffered(0)==0);
  mixer.set_master_gain(1);mixer.set_gain(0,1);mixer.set_filter_hz(0,0);
  mixer.set_crossfader(0);
  mixer.set_enabled(0,true);
  std::array<StereoFrame,64> quiet{};
  for(auto& x:quiet)x={.125f,.125f};
  REQUIRE(mixer.enqueue(0,quiet.data(),quiet.size())==quiet.size());
  mixer.render(out.data(),nullptr,64);
  REQUIRE(out[0].left>.088f&&out[0].left<.089f);
  REQUIRE(mixer.buffered(0)==0);
}
static void stems_test(){
  FourStemBus bus;
  std::array<StereoFrame,64> audio{},out{};
  for(auto& frame:audio)frame={0.15f,0.2f};
  for(std::size_t d=0;d<4;++d){
    bus.configure(d,true,false,false,1);
    REQUIRE(bus.enqueue(d,audio.data(),64)==64);
  }
  REQUIRE(bus.render(out.data(),64));
  REQUIRE(std::abs(out[0].left-0.6f)<0.0001f);
  bus.configure(1,true,false,true,1);
  for(std::size_t d=0;d<4;++d)bus.enqueue(d,audio.data(),64);
  bus.render(out.data(),64);
  REQUIRE(std::abs(out[0].left-.15f)<0.0001f);
  bus.configure(1,true,true,true,1);
  for(std::size_t d=0;d<4;++d)bus.enqueue(d,audio.data(),64);
  bus.render(out.data(),64);
  REQUIRE(out[0].left==0);
  REQUIRE(!bus.render(out.data(),0)&&!bus.render(out.data(),2049));
}
static void timing_test(){
  CallbackDiagnostics report;
  REQUIRE(report.percentile_us(0.95)==0);
  for(int i=0;i<99;++i)report.record(100,5333);
  report.record(6000,5333,true);
  REQUIRE(report.callbacks()==100);
  REQUIRE(report.callback_overruns()==1&&report.late_signals()==1);
  REQUIRE(report.percentile_us(.95)==200&&report.percentile_us(.99)==200);
  REQUIRE(report.max_cpu_us()==6000&&report.percentile_us(1.0)==6100);
  REQUIRE(report.percentile_us(-1)==0);
  std::vector<float> reference(512,0),capture(1024,0);
  for(int i=0;i<512;++i)
    reference[i]=0.4f*std::sin(0.11f*i)+0.5f*std::sin(0.35f*i);
  for(int i=0;i<512;++i)capture[i+128]=reference[i];
  const auto lag=estimate_loopback_lag(reference.data(),reference.size(),capture.data(),capture.size(),256);
  REQUIRE(lag.has_value()&&lag->lag_frames==128&&lag->confidence>.99);
  REQUIRE(std::abs(sample_latency_ms(128,48000)-2.6666666)<.0001);
  REQUIRE(!estimate_loopback_lag(reference.data(),reference.size(),capture.data(),capture.size(),1024));
  REQUIRE(!estimate_loopback_lag(nullptr,512,capture.data(),1024,256));
}
static void controller_test(){
  JogCounter14 jog;
  REQUIRE(!jog.observe(16382,1000000000));
  const auto forward=jog.observe(2,1100000000);
  REQUIRE(forward&&forward->delta==4&&forward->ticks_per_second>39);
  const auto backward=jog.observe(16382,1200000000);
  REQUIRE(backward&&backward->delta==-4);
  REQUIRE(!jog.observe(16382,1100000000));
  REQUIRE(!jog.observe(16384,1300000000));
  REQUIRE(!jog.observe(800,1400000000));
  jog.reset();REQUIRE(!jog.observe(0,1500000000));
  QuadratureDirection q;
  REQUIRE(!q.observe(0,0));
  REQUIRE(!q.observe(1,0));
  const auto a=q.observe(.98f,.2f);
  REQUIRE(a&&a->direction==1&&a->rotations>0);
  q.reset();REQUIRE(!q.observe(1,0));
  const auto b=q.observe(.98f,-.2f);
  REQUIRE(b&&b->direction==-1&&b->rotations<0);
  REQUIRE(!q.observe(0,0));
}
int main(){
  mixer_test();stems_test();timing_test();controller_test();
  std::cout<<"Native mixer / 4-stem bus / timing / jog / generic quadrature: PASS (synthetic only)\n";
}
