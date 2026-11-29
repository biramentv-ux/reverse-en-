#include <vector_audio/native_transport_commands.hpp>
#include <array>
#include <atomic>
#include <cmath>
#include <iostream>
#include <stdexcept>
using namespace vector_audio;
#define CHECK(x) do { if(!(x)) throw std::runtime_error("FAILED: " #x); } while(false)
struct Timeline final : NativeTimelineActions {
  std::size_t deck=999;
  std::uint64_t start=0,end=0;
  std::int64_t jog=0;
  int seeks=0,loops=0,jogs=0,plays=0,scratchChanges=0,absolute=0;
  double scratchSpeed=0;bool scratchEnabled=false;
  void set_playing(std::size_t d,bool) override{deck=d;++plays;}
  bool seek_ms(std::size_t d,std::uint64_t ms) override{deck=d;start=ms;++seeks;return true;}
  bool loop_ms(std::size_t d,std::uint64_t a,std::uint64_t b) override{
    deck=d;start=a;end=b;++loops;return true;
  }
  bool jog_ms(std::size_t d,std::int64_t delta) override{deck=d;jog=delta;++jogs;return true;}
  bool scratch_rate(std::size_t d,double rate,bool active) override{
    deck=d;scratchSpeed=rate;scratchEnabled=active;++scratchChanges;return true;
  }
  bool scratch_at_ms(std::size_t d,std::uint64_t ms,double rate) override{
    deck=d;start=ms;scratchSpeed=rate;++absolute;return true;
  }
};
int main(){
  RealtimeMixer mixer;
  std::atomic<bool> running{true};
  NativeTransportCommands controls(mixer,{true,true,false,false},running);
  CHECK(controls.handle("PLAY A"));
  CHECK(controls.handle("PLAY B"));
  std::array<StereoFrame,64> src{},output{};
  for(auto& x:src)x={0.2f,0.2f};
  mixer.enqueue(0,src.data(),64);
  mixer.enqueue(1,src.data(),64);
  CHECK(mixer.render(output.data(),nullptr,64));
  CHECK(output[0].left>.27f&&output[0].left<.29f);
  CHECK(controls.handle("PAUSE A"));
  mixer.enqueue(0,src.data(),64);
  mixer.enqueue(1,src.data(),64);
  CHECK(mixer.render(output.data(),nullptr,64));
  CHECK(output[0].left>.14f&&output[0].left<.15f);
  CHECK(controls.handle("GAIN B 0.5"));
  mixer.enqueue(1,src.data(),64);
  CHECK(mixer.render(output.data(),nullptr,64));
  CHECK(output[0].left>.07f&&output[0].left<.08f);
  CHECK(controls.handle("XFADE -1"));
  mixer.enqueue(1,src.data(),64);
  CHECK(mixer.render(output.data(),nullptr,64));
  CHECK(std::abs(output[0].left)<0.00001f);
  CHECK(controls.handle("PLAY A"));
  mixer.enqueue(0,src.data(),64);
  CHECK(mixer.render(output.data(),nullptr,64));
  CHECK(output[0].left>.19f);
  CHECK(controls.handle("MASTER 0"));
  mixer.enqueue(0,src.data(),64);
  CHECK(mixer.render(output.data(),nullptr,64));
  CHECK(output[0].left==0.0f);
  for(const auto line:{"","play A","PAUSE C","GAIN C 1","XFADE 2","MASTER -1",
                       "GAIN A nan","XFADE inf","PAUSE A extra","STOP extra",
                       "GAIN A 0.5 extra","PLAY AA","GAIN A 1e500"}){
    CHECK(!controls.handle(line));
  }

  Timeline timeline;
  NativeTransportCommands with_timeline(mixer,{true,true,false,false},running,&timeline);
  CHECK(!controls.handle("SEEK A 100"));
  CHECK(with_timeline.handle("SEEK A 23000"));
  CHECK(timeline.seeks==1&&timeline.deck==0&&timeline.start==23000);
  CHECK(with_timeline.handle("LOOP B 1200 4800"));
  CHECK(timeline.loops==1&&timeline.deck==1&&timeline.start==1200&&timeline.end==4800);
  CHECK(with_timeline.handle("LOOP B OFF"));
  CHECK(timeline.loops==2&&timeline.start==0&&timeline.end==0);
  CHECK(with_timeline.handle("JOG A -250"));
  CHECK(timeline.jogs==1&&timeline.jog==-250);
  CHECK(with_timeline.handle("PAUSE A")&&timeline.plays==1);
  CHECK(with_timeline.handle("SCRATCH A -1.5"));
  CHECK(timeline.scratchChanges==1&&timeline.scratchEnabled&&timeline.scratchSpeed==-1.5);
  CHECK(with_timeline.handle("SCRATCH A 0"));
  CHECK(timeline.scratchChanges==2&&timeline.scratchSpeed==0);
  CHECK(with_timeline.handle("SCRATCH B OFF"));
  CHECK(timeline.scratchChanges==3&&!timeline.scratchEnabled&&timeline.deck==1);
  for(const auto invalidScratch:{"SCRATCH A nan","SCRATCH A inf","SCRATCH A 4.01",
    "SCRATCH A -4.1","SCRATCH A 0.2oops","SCRATCH A OFF EXTRA",
    "SCRATCH C 1","SCRATCH A 1e2","SCRATCH A -","SCRATCH A +1",
    "SCRATCH A 1 2"}){
    CHECK(!with_timeline.handle(invalidScratch));
  }
  CHECK(timeline.scratchChanges==3);
  CHECK(with_timeline.handle("ABS B 28000 -1.125"));
  CHECK(timeline.absolute==1&&timeline.deck==1&&timeline.start==28000&&
    std::abs(timeline.scratchSpeed+1.125)<1.e-6);
  CHECK(with_timeline.handle("ABS A 0 0"));
  CHECK(timeline.absolute==2);
  for(const auto invalidAbsolute:{"ABS C 10 1","ABS A -1 1","ABS A 3600001 1",
    "ABS A 100 2.01","ABS A 100 -2.1","ABS A 100 nan",
    "ABS A 100 1e1","ABS A 100 1\nSTOP","ABS A 10 1 2","ABS A 1 +1"}){
    CHECK(!with_timeline.handle(invalidAbsolute));
  }
  CHECK(timeline.absolute==2);
  const int original_seeks=timeline.seeks,original_loops=timeline.loops,original_jogs=timeline.jogs;
  for(const auto invalid:{"SEEK C 100","SEEK A -1","SEEK A 3600001","SEEK A 10foo",
                          "SEEK A 10 20","LOOP A 500 200","LOOP A -2 300",
                          "LOOP A 100 3600001","LOOP A OFF EXTRA",
                          "JOG A 0","JOG A 501","JOG A -501","JOG A -nan",
                          "JOG A 10 20","JOG D -50"}){
    CHECK(!with_timeline.handle(invalid));
  }
  CHECK(timeline.seeks==original_seeks&&timeline.loops==original_loops&&
        timeline.jogs==original_jogs);
  CHECK(running.load());
  CHECK(controls.handle("STOP"));
  CHECK(!running.load());
  std::cout<<"Native desktop transport parser / four-deck mixer: PASS (synthetic)\n";
}
