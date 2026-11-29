#pragma once
#include "realtime_mixer.hpp"
#include <array>
#include <atomic>
#include <charconv>
#include <cmath>
#include <cstdint>
#include <locale>
#include <optional>
#include <sstream>
#include <string>
#include <string_view>

namespace vector_audio {
// This contract runs exclusively on the non-realtime WAV feeder thread.
// Native absolute-timecode, pitch/time-stretch and vinyl emulation are NOT
// implied by this seek/loop/jog interface.
class NativeTimelineActions {
public:
  virtual ~NativeTimelineActions()=default;
  virtual void set_playing(std::size_t deck,bool playing)=0;
  virtual bool seek_ms(std::size_t deck,std::uint64_t milliseconds)=0;
  virtual bool loop_ms(std::size_t deck,std::uint64_t start,std::uint64_t end)=0;
  virtual bool jog_ms(std::size_t deck,std::int64_t delta)=0;
  virtual bool scratch_rate(std::size_t deck,double speed,bool active)=0;
  // Original VECTOR-ABS media position and signed speed, non-RT producer.
  virtual bool scratch_at_ms(std::size_t deck,std::uint64_t ms,double speed)=0;
};
class NativeTransportCommands final {
public:
  NativeTransportCommands(RealtimeMixer& mixer,const std::array<bool,4>& loaded,
                          std::atomic<bool>& running,
                          NativeTimelineActions* timeline=nullptr) noexcept
    :mixer_(mixer),loaded_(loaded),running_(running),timeline_(timeline){}
  [[nodiscard]] bool handle(std::string_view line){
    if(line.empty()||line.size()>80)return false;
    for(char c:line)
      if(static_cast<unsigned char>(c)<32||static_cast<unsigned char>(c)>126)return false;
    std::istringstream input{std::string(line)};
    input.imbue(std::locale::classic());
    std::string action,deck,token,extra;
    if(!(input>>action))return false;
    if(action=="STOP"){
      if(input>>extra)return false;
      running_.store(false,std::memory_order_release);return true;
    }
    if(action=="XFADE"||action=="MASTER"){
      double level=0;
      if(!(input>>level)||(input>>extra)||!std::isfinite(level))return false;
      if(action=="XFADE"){
        if(level<-1||level>1)return false;
        mixer_.set_crossfader(static_cast<float>(level));
      }else{
        if(level<0||level>2)return false;
        mixer_.set_master_gain(static_cast<float>(level));
      }
      return true;
    }
    if(action!="PLAY"&&action!="PAUSE"&&action!="GAIN"&&
       action!="SEEK"&&action!="LOOP"&&action!="JOG"&&action!="SCRATCH"&&action!="ABS")return false;
    if(!(input>>deck)||deck.size()!=1||deck[0]<'A'||deck[0]>'D')return false;
    const auto index=static_cast<std::size_t>(deck[0]-'A');
    if(!loaded_[index])return false;
    if(action=="GAIN"){
      double gain=0;
      if(!(input>>gain)||(input>>extra)||!std::isfinite(gain)||gain<0||gain>2)return false;
      mixer_.set_gain(index,static_cast<float>(gain));return true;
    }
    if(action=="PLAY"||action=="PAUSE"){
      if(input>>extra)return false;
      if(timeline_)timeline_->set_playing(index,action=="PLAY");
      else mixer_.set_enabled(index,action=="PLAY");
      return true;
    }
    if(!timeline_||!(input>>token))return false;
    if(action=="SCRATCH"){
      if(input>>extra)return false;
      if(token=="OFF")return timeline_->scratch_rate(index,0,false);
      // Parse canonical signed decimal; reject NaN, Infinity, exponents,
      // whitespace, silent locale coercions and other commands.
      if(token.size()>12)return false;
      std::size_t digits=0,dots=0;
      for(std::size_t i=0;i<token.size();++i){
        const char c=token[i];
        if(c>='0'&&c<='9'){++digits;continue;}
        if(c=='.'){if(++dots>1)return false;continue;}
        if(c=='-'&&i==0)continue;
        return false;
      }
      if(digits==0)return false;
      double speed=0;
      const auto result=std::from_chars(token.data(),token.data()+token.size(),speed);
      return result.ec==std::errc{}&&result.ptr==token.data()+token.size()&&
        std::isfinite(speed)&&speed>=-4.0&&speed<=4.0&&
        timeline_->scratch_rate(index,speed,true);
    }
    if(action=="ABS"){
      const auto position=unsigned_number(token,3600000);
      std::string speed_token;
      if(!position||!(input>>speed_token)||(input>>extra))return false;
      const auto speed=decimal_rate(speed_token);
      return speed&&timeline_->scratch_at_ms(index,*position,*speed);
    }
    if(action=="SEEK"){
      if(input>>extra)return false;
      const auto ms=unsigned_number(token,3600000);
      return ms&&timeline_->seek_ms(index,*ms);
    }
    if(action=="JOG"){
      if(input>>extra)return false;
      const auto dt=signed_number(token,500);
      return dt&&*dt!=0&&timeline_->jog_ms(index,*dt);
    }
    if(token=="OFF"){
      return action=="LOOP"&&!(input>>extra)&&timeline_->loop_ms(index,0,0);
    }
    if(action!="LOOP")return false;
    const auto start=unsigned_number(token,3600000);
    std::string end_token;
    if(!start||!(input>>end_token)||(input>>extra))return false;
    const auto end=unsigned_number(end_token,3600000);
    return end&&*end>*start&&timeline_->loop_ms(index,*start,*end);
  }
private:
  static std::optional<double> decimal_rate(std::string_view token){
    if(token.empty()||token.size()>12)return std::nullopt;
    std::size_t digits=0,dots=0;
    for(std::size_t i=0;i<token.size();++i){
      const auto c=token[i];
      if(c>='0'&&c<='9'){++digits;continue;}
      if(c=='.'&&++dots==1)continue;
      if(c=='-'&&i==0)continue;
      return std::nullopt;
    }
    if(!digits)return std::nullopt;
    double speed=0;
    const auto result=std::from_chars(token.data(),token.data()+token.size(),speed);
    if(result.ec!=std::errc{}||result.ptr!=token.data()+token.size()||
       !std::isfinite(speed)||speed<-2||speed>2)return std::nullopt;
    return speed;
  }
  static std::optional<std::uint64_t> unsigned_number(std::string_view token,std::uint64_t max){
    if(token.empty())return std::nullopt;
    std::uint64_t value=0;
    const auto result=std::from_chars(token.data(),token.data()+token.size(),value);
    if(result.ec!=std::errc{}||result.ptr!=token.data()+token.size()||value>max)return std::nullopt;
    return value;
  }
  static std::optional<std::int64_t> signed_number(std::string_view token,std::int64_t max){
    if(token.empty())return std::nullopt;
    std::int64_t value=0;
    const auto result=std::from_chars(token.data(),token.data()+token.size(),value);
    if(result.ec!=std::errc{}||result.ptr!=token.data()+token.size()||value<-max||value>max)return std::nullopt;
    return value;
  }
  RealtimeMixer& mixer_;
  const std::array<bool,4> loaded_;
  std::atomic<bool>& running_;
  NativeTimelineActions* timeline_;
};
} // namespace vector_audio
