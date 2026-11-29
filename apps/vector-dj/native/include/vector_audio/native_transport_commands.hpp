#pragma once
#include "realtime_mixer.hpp"
#include <array>
#include <atomic>
#include <cmath>
#include <locale>
#include <sstream>
#include <string>
#include <string_view>

namespace vector_audio {
// ASCII command protocol from one trusted desktop host via a local anonymous
// stdin pipe. Parse/apply only on the NON-RT feeder. The audio callback reads
// atomic deck parameters and never parses strings, allocates or takes a lock.
//
//   PLAY A | PAUSE A | GAIN A 0.0..2.0 | XFADE -1.0..1.0
//   MASTER 0.0..2.0 | STOP
//
// No filenames, seeks, arbitrary executable instructions, or remote sockets.
class NativeTransportCommands final {
public:
  NativeTransportCommands(RealtimeMixer& mixer,const std::array<bool,4>& loaded,
                          std::atomic<bool>& running) noexcept
    :mixer_(mixer),loaded_(loaded),running_(running){}
  [[nodiscard]] bool handle(std::string_view line) {
    if(line.empty()||line.size()>80)return false;
    for(char c:line)if(static_cast<unsigned char>(c)<32||static_cast<unsigned char>(c)>126)return false;
    std::istringstream input{std::string(line)};
    input.imbue(std::locale::classic());
    std::string action,deck,extra;
    if(!(input>>action))return false;
    if(action=="STOP"){
      if(input>>extra)return false;
      running_.store(false,std::memory_order_release);
      return true;
    }
    if(action=="XFADE"||action=="MASTER"){
      double level=0;
      if(!(input>>level)||(input>>extra)||!std::isfinite(level))return false;
      if(action=="XFADE"){
        if(level<-1.0||level>1.0)return false;
        mixer_.set_crossfader(static_cast<float>(level));
      }else{
        if(level<0.0||level>2.0)return false;
        mixer_.set_master_gain(static_cast<float>(level));
      }
      return true;
    }
    if(action!="PLAY"&&action!="PAUSE"&&action!="GAIN")return false;
    if(!(input>>deck)||deck.size()!=1||deck[0]<'A'||deck[0]>'D')return false;
    const auto index=static_cast<std::size_t>(deck[0]-'A');
    if(!loaded_[index])return false;
    if(action=="GAIN"){
      double gain=0;
      if(!(input>>gain)||(input>>extra)||!std::isfinite(gain)||gain<0||gain>2)return false;
      mixer_.set_gain(index,static_cast<float>(gain));
      return true;
    }
    if(input>>extra)return false;
    mixer_.set_enabled(index,action=="PLAY");
    return true;
  }
private:
  RealtimeMixer& mixer_;
  const std::array<bool,4> loaded_;
  std::atomic<bool>& running_;
};
} // namespace vector_audio
