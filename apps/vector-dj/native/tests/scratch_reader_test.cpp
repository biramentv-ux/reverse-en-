#include <vector_audio/scratch_reader.hpp>
#include <array>
#include <cmath>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <stdexcept>
using namespace vector_audio;
#define CHECK(x) do {if(!(x))throw std::runtime_error("FAILED: " #x);}while(false)
namespace {
void put16(std::ofstream& f,std::uint16_t n){
 const char b[2]={static_cast<char>(n&255),static_cast<char>((n>>8)&255)};
 f.write(b,2);
}
void put32(std::ofstream& f,std::uint32_t n){
 for(int i=0;i<4;++i){const char b=static_cast<char>((n>>(i*8))&255);f.write(&b,1);}
}
}
int main(){
 const auto file=std::filesystem::temp_directory_path()/"vector-scratch-synth.wav";
 try{
  {
   std::ofstream out(file,std::ios::binary|std::ios::trunc);
   out.write("RIFF",4);put32(out,36+512*4);out.write("WAVEfmt ",8);
   put32(out,16);put16(out,1);put16(out,2);put32(out,48000);
   put32(out,192000);put16(out,4);put16(out,16);
   out.write("data",4);put32(out,512*4);
   for(int i=0;i<512;++i){
    // Deterministic ramp: frame n is n/1024, safe from clipping.
    put16(out,static_cast<std::uint16_t>(i*32));
    put16(out,static_cast<std::uint16_t>(i*32));
   }
  }
  {
   StereoWavReader reader(file,48000);
   DiskScratchReader player(reader);
   std::array<StereoFrame,256> sample{};
   player.set(300,-1);
   CHECK(player.read(sample.data(),5)==5);
   CHECK(std::abs(sample[0].left-300.0f/1024)<1e-5f);
   CHECK(std::abs(sample[4].left-296.0f/1024)<1e-5f);
   player.set(260,0.5);
   CHECK(player.read(sample.data(),4)==4);
   CHECK(std::abs(sample[0].left-260.0f/1024)<1e-5f);
   CHECK(std::abs(sample[1].left-260.5f/1024)<1e-5f);
   player.set(1,-1);
   CHECK(player.read(sample.data(),5)==2);
   CHECK(sample[2].left==0);
   player.set(510,2);
   CHECK(player.read(sample.data(),4)==1);
   CHECK(sample[1].left==0);
   bool failed=false;
   try{player.set(10,4.1);}catch(const std::invalid_argument&){failed=true;}
   CHECK(failed);
   failed=false;try{player.set(512,1);}catch(const std::out_of_range&){failed=true;}
   CHECK(failed);
  }
  std::filesystem::remove(file);
  std::cout<<"Buffered reverse/forward WAV scratch and interpolation: PASS synthetic\n";
 }catch(...){std::filesystem::remove(file);throw;}
}
