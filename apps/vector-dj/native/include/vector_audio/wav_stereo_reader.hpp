#pragma once
#include "spsc_stereo_ring.hpp"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <limits>
#include <stdexcept>
namespace vector_audio {
// Deliberately narrow, independently implemented WAV reader. NO decoding on
// the audio callback. PCM16 or IEEE_FLOAT32, stereo, exact configured rate.
// Unsupported codecs, RF64, extensible fmt and truncated chunks fail closed.
class StereoWavReader final {
public:
  StereoWavReader(const std::filesystem::path& path,std::uint32_t expected_rate):file_(path,std::ios::binary) {
    if(!file_)throw std::runtime_error("Cannot open selected WAV file");
    file_.seekg(0,std::ios::end);
    const auto length=file_.tellg();
    if(length<44||length>static_cast<std::streamoff>(2LL*1024*1024*1024))
      throw std::runtime_error("WAV must be between 44 bytes and 2 GiB");
    file_size_=static_cast<std::uint64_t>(length);
    file_.seekg(0);
    std::array<unsigned char,12> header{};
    bytes(header.data(),header.size());
    if(std::memcmp(header.data(),"RIFF",4)!=0||std::memcmp(header.data()+8,"WAVE",4)!=0)
      throw std::runtime_error("WAV RIFF/WAVE header required");
    const auto riff_end=static_cast<std::uint64_t>(le32(header.data()+4))+8;
    if(riff_end>file_size_||riff_end<44)throw std::runtime_error("Invalid RIFF size");
    bool format_seen=false,data_seen=false;
    std::uint64_t offset=12;
    while(offset+8<=riff_end){
      std::array<unsigned char,8> chunk{};
      file_.seekg(static_cast<std::streamoff>(offset));
      bytes(chunk.data(),chunk.size());
      const std::uint32_t size=le32(chunk.data()+4);
      const std::uint64_t body=offset+8;
      const std::uint64_t end=body+size;
      if(end>riff_end||end>file_size_)throw std::runtime_error("Truncated WAV chunk");
      if(std::memcmp(chunk.data(),"fmt ",4)==0){
        if(format_seen||size<16||size>64)throw std::runtime_error("Unsupported WAV fmt chunk");
        std::array<unsigned char,64> format{};
        bytes(format.data(),size);
        const auto code=le16(format.data());
        if(code!=1&&code!=3)throw std::runtime_error("Only PCM16/IEEE_FLOAT WAV supported");
        if(le16(format.data()+2)!=2||le32(format.data()+4)!=expected_rate)
          throw std::runtime_error("WAV requires exact stereo and matching sample rate");
        bits_=le16(format.data()+14);
        if((code==1&&bits_!=16)||(code==3&&bits_!=32))
          throw std::runtime_error("Unsupported WAV sample bit depth");
        const auto align=le16(format.data()+12);
        if(align!=2*(bits_/8)||le32(format.data()+8)!=expected_rate*align)
          throw std::runtime_error("Invalid WAV block alignment");
        format_seen=true;
      }else if(std::memcmp(chunk.data(),"data",4)==0){
        if(data_seen||size==0)throw std::runtime_error("WAV must contain one nonempty data chunk");
        data_seen=true;data_start_=body;data_bytes_=size;
      }
      offset=end+(size&1u);
    }
    if(!format_seen||!data_seen||data_bytes_%(2*(bits_/8))!=0)
      throw std::runtime_error("Invalid WAV data/format alignment");
    file_.clear();file_.seekg(static_cast<std::streamoff>(data_start_));
    if(!file_)throw std::runtime_error("Cannot seek to WAV samples");
  }
  StereoWavReader(const StereoWavReader&)=delete;
  StereoWavReader& operator=(const StereoWavReader&)=delete;
  [[nodiscard]] std::uint64_t total_frames()const noexcept{return data_bytes_/(2*(bits_/8));}
  [[nodiscard]] std::uint64_t frames_read()const noexcept{return frames_read_;}
  // Seek is exclusively non-realtime. Caller first flushes old queued audio,
  // then repositions this reader and resumes the feed.
  void seek_frame(std::uint64_t frame){
    if(frame>total_frames())throw std::out_of_range("WAV seek outside file");
    const auto bytes_per_frame=static_cast<std::uint64_t>(2*(bits_/8));
    file_.clear();
    file_.seekg(static_cast<std::streamoff>(data_start_+frame*bytes_per_frame),std::ios::beg);
    if(!file_)throw std::runtime_error("WAV seek failed");
    frames_read_=frame;
  }
  std::size_t read(StereoFrame* out,std::size_t count){
    if(!out||!count||count>256)throw std::invalid_argument("WAV read block must be 1..256 frames");
    const std::size_t frames=static_cast<std::size_t>(std::min<std::uint64_t>(count,total_frames()-frames_read_));
    const auto bytes_to_read=frames*2*(bits_/8);
    if(!frames)return 0;
    std::array<unsigned char,256*8> raw{};
    bytes(raw.data(),bytes_to_read);
    for(std::size_t i=0;i<frames;++i){
      if(bits_==16){
        const auto l=static_cast<std::int16_t>(le16(raw.data()+i*4));
        const auto r=static_cast<std::int16_t>(le16(raw.data()+i*4+2));
        out[i]={static_cast<float>(l)/32768.f,static_cast<float>(r)/32768.f};
      }else{
        float l=0,r=0;
        std::memcpy(&l,raw.data()+i*8,4);
        std::memcpy(&r,raw.data()+i*8+4,4);
        if(!std::isfinite(l)||!std::isfinite(r))
          throw std::runtime_error("WAV contains non-finite float samples");
        out[i]={std::clamp(l,-1.f,1.f),std::clamp(r,-1.f,1.f)};
      }
    }
    frames_read_+=frames;
    return frames;
  }
private:
  static std::uint16_t le16(const unsigned char* x)noexcept {
    return static_cast<std::uint16_t>(x[0]|(static_cast<std::uint16_t>(x[1])<<8));
  }
  static std::uint32_t le32(const unsigned char* x)noexcept {
    return static_cast<std::uint32_t>(x[0])|
      (static_cast<std::uint32_t>(x[1])<<8)|
      (static_cast<std::uint32_t>(x[2])<<16)|
      (static_cast<std::uint32_t>(x[3])<<24);
  }
  void bytes(unsigned char* ptr,std::size_t n){
    file_.read(reinterpret_cast<char*>(ptr),static_cast<std::streamsize>(n));
    if(!file_)throw std::runtime_error("Truncated WAV sample or chunk");
  }
  std::ifstream file_;
  std::uint64_t file_size_{0},data_start_{0},data_bytes_{0},frames_read_{0};
  std::uint16_t bits_{0};
};
} // namespace vector_audio
