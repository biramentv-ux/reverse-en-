#include <vector_audio/wav_stereo_reader.hpp>
#include <array>
#include <cmath>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <vector>
using namespace vector_audio;
#define REQUIRE(cond) do {if(!(cond))throw std::runtime_error("FAILED: " #cond);} while(false)
namespace {
void write16(std::ofstream& f,std::uint16_t x){
 const char b[2]={static_cast<char>(x&255),static_cast<char>((x>>8)&255)};f.write(b,2);
}
void write32(std::ofstream& f,std::uint32_t x){
 for(unsigned i=0;i<4;++i){const char b=static_cast<char>((x>>(i*8))&255);f.write(&b,1);}
}
void make_wav(const std::filesystem::path& file,bool bad=false){
 std::ofstream f(file,std::ios::binary|std::ios::trunc);
 f.write(bad?"RIFF":"RIFF",4);write32(f,36+16);
 f.write("WAVEfmt ",8);write32(f,16);write16(f,1);write16(f,2);
 write32(f,bad?44100:48000);write32(f,192000);write16(f,4);write16(f,16);
 f.write("data",4);write32(f,16);
 for(int i=0;i<4;++i){write16(f,static_cast<std::uint16_t>(32767-i));write16(f,static_cast<std::uint16_t>(-32768+i));}
}
}
int main(){
 const auto file=std::filesystem::temp_directory_path()/"vector-native-wav-test.wav";
 const auto invalid=std::filesystem::temp_directory_path()/"vector-native-wav-bad-test.wav";
 try{
  make_wav(file);
  bool fail=false;
  {
  StereoWavReader reader(file,48000);
  REQUIRE(reader.total_frames()==4&&reader.frames_read()==0);
  std::array<StereoFrame,256> frames{};
  REQUIRE(reader.read(frames.data(),3)==3);
  REQUIRE(std::abs(frames[0].left-32767.f/32768)<.0001f);
  REQUIRE(frames[0].right==-1);
  REQUIRE(reader.read(frames.data(),256)==1);
  REQUIRE(reader.read(frames.data(),256)==0);
  reader.seek_frame(2);
  REQUIRE(reader.frames_read()==2);
  REQUIRE(reader.read(frames.data(),1)==1);
  REQUIRE(std::abs(frames[0].left-32765.f/32768)<.0001f);
  reader.seek_frame(0);
  REQUIRE(reader.read(frames.data(),1)==1);
  REQUIRE(std::abs(frames[0].left-32767.f/32768)<.0001f);
  fail=false;
  try{reader.seek_frame(5);}catch(const std::out_of_range&){fail=true;}
  REQUIRE(fail);
  fail=false;
  try{reader.read(frames.data(),257);}catch(const std::invalid_argument&){fail=true;}
  REQUIRE(fail);
  } // Close the WAV stream before deleting it on Windows.
  make_wav(invalid,true);
  fail=false;
  try{StereoWavReader broken(invalid,48000);}catch(const std::runtime_error&){fail=true;}
  REQUIRE(fail);
  std::filesystem::remove(file);std::filesystem::remove(invalid);
  std::cout<<"WAV decode / alignment / truncated input checks: PASS (synthetic)\n";
  return 0;
 }catch(...){std::filesystem::remove(file);std::filesystem::remove(invalid);throw;}
}
