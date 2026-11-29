#pragma once
#include "wav_stereo_reader.hpp"
#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <stdexcept>

namespace vector_audio {
// Non-realtime buffered disk-backed varispeed player. Supports reverse sample
// order and linear interpolation at an independently signed playback rate.
// This is REAL audio scrubbing (not relative seek jumps), but not a certified
// vinyl motor model, key-lock or phase-locked/absolute DVS transport.
// Never call from a WASAPI/ASIO audio callback: it may perform filesystem I/O.
class DiskScratchReader final {
public:
  explicit DiskScratchReader(StereoWavReader& file):file_(file){}
  void set(double frame,double speed){
    if(!std::isfinite(frame)||frame<0||frame>=static_cast<double>(file_.total_frames()))
      throw std::out_of_range("Scratch frame outside WAV");
    if(!std::isfinite(speed)||speed<-4.0||speed>4.0)
      throw std::invalid_argument("Scratch speed must be -4..+4");
    position_=frame;speed_=speed;ready_=true;
  }
  void set_speed(double speed){
    if(!ready_||!std::isfinite(speed)||speed<-4||speed>4)
      throw std::invalid_argument("Invalid active scratch rate");
    speed_=speed;
  }
  [[nodiscard]] double frame_position()const noexcept{return position_;}
  [[nodiscard]] double speed()const noexcept{return speed_;}
  // Exits at physical file bounds rather than wrapping to a surprise position.
  [[nodiscard]] std::size_t read(StereoFrame* out,std::size_t count) {
    if(!ready_||!out||count==0||count>256)throw std::invalid_argument("Invalid scratch block");
    std::size_t produced=0;
    for(;produced<count;++produced){
      if(position_<0||position_>=static_cast<double>(file_.total_frames()))break;
      const auto index=static_cast<std::uint64_t>(position_);
      const auto fraction=static_cast<float>(position_-static_cast<double>(index));
      const auto a=sample(index);
      const auto b=sample((std::min)(index+1,file_.total_frames()-1));
      out[produced]={a.left+(b.left-a.left)*fraction,
                     a.right+(b.right-a.right)*fraction};
      position_+=speed_;
    }
    for(std::size_t i=produced;i<count;++i)out[i]={};
    return produced;
  }
private:
  [[nodiscard]] StereoFrame sample(std::uint64_t index){
    if(index>=cache_start_&&index-cache_start_<cache_count_)
      return cache_[static_cast<std::size_t>(index-cache_start_)];
    // Reserve 200 frames behind for economical reverse scrubbing. Forward
    // buffers start near the cursor and are independently bounded.
    const auto offset=speed_<0?static_cast<std::uint64_t>(200):static_cast<std::uint64_t>(8);
    cache_start_=index>offset?index-offset:0;
    file_.seek_frame(cache_start_);
    const auto count=static_cast<std::size_t>((std::min)(
      static_cast<std::uint64_t>(cache_.size()),file_.total_frames()-cache_start_));
    cache_count_=file_.read(cache_.data(),count);
    if(index<cache_start_||index-cache_start_>=cache_count_)
      throw std::runtime_error("Scratch buffer refill failed");
    return cache_[static_cast<std::size_t>(index-cache_start_)];
  }
  StereoWavReader& file_;
  std::array<StereoFrame,256> cache_{};
  std::uint64_t cache_start_{0};
  std::size_t cache_count_{0};
  double position_{0},speed_{1};
  bool ready_{false};
};
} // namespace vector_audio
