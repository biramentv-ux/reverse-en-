#include <vector_audio/native_transport_commands.hpp>
#include <array>
#include <atomic>
#include <cmath>
#include <iostream>
#include <stdexcept>
using namespace vector_audio;
#define CHECK(x) do { if(!(x)) throw std::runtime_error("FAILED: " #x); } while(false)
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
  CHECK(running.load());
  CHECK(controls.handle("STOP"));
  CHECK(!running.load());
  std::cout<<"Native desktop transport parser / four-deck mixer: PASS (synthetic)\n";
}
