#include <vector_audio/spsc_stereo_ring.hpp>
#include <vector_audio/offline_backend.hpp>
#include <array>
#include <stdexcept>
#include <cstdint>
#include <iostream>

using namespace vector_audio;
#define REQUIRE(expression) do {if(!(expression))throw std::runtime_error("Failed: " #expression);} while(false)

static void test_ring(){
  SpscStereoRing<8> ring;
  const StereoFrame in[]={{1,2},{3,4},{5,6},{7,8},{9,10},{11,12},{13,14},{15,16}};
  StereoFrame out[8]{};
  REQUIRE(ring.write(in,6)==6);REQUIRE(ring.read(out,4)==4);
  REQUIRE(out[0].left==1&&out[3].right==8);
  REQUIRE(ring.write(in+4,4)==4);REQUIRE(ring.buffered()==6);
  REQUIRE(ring.read(out,6)==6);
  REQUIRE(out[0].left==9&&out[1].left==11&&out[2].left==9);
  REQUIRE(ring.read(out,2)==0);REQUIRE(ring.underruns()==1);
  REQUIRE(out[0].left==0&&out[1].right==0);
  REQUIRE(ring.write(in,8)==8);REQUIRE(ring.write(in,1)==0);REQUIRE(ring.overflows()==1);
}
struct RenderState {std::uint64_t count{};};
static void render(StereoFrame* out,std::size_t n,void* context) noexcept {
  auto& s=*static_cast<RenderState*>(context);
  for(std::size_t i=0;i<n;++i){out[i]={0.25f,-0.25f};}
  s.count+=n;
}
static void test_offline(){
  OfflineBackend output({48000,256});RenderState state;
  std::array<StereoFrame,256> frames{};
  REQUIRE(!output.pump(frames.data(),frames.size()));
  output.start(&render,&state);
  // 1 hour of audio-clock frame accounting, simulated, NOT a real-time run.
  constexpr std::uint64_t target=48000ULL*3600ULL;
  for(std::uint64_t elapsed=0;elapsed<target;elapsed+=256)
    REQUIRE(output.pump(frames.data(),256));
  REQUIRE(output.rendered_frames()==target);
  REQUIRE(state.count==target);
  REQUIRE(frames.front().left==0.25f&&frames.back().right==-0.25f);
  output.stop();REQUIRE(!output.pump(frames.data(),256));
}
int main(){test_ring();test_offline();std::cout<<"native ring and simulated audio clock: PASS (not hardware acceptance)\n";}
