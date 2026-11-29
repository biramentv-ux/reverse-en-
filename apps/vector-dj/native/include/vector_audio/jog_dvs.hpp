#pragma once
#include <cmath>
#include <cstdint>
#include <optional>
namespace vector_audio {
// License-neutral 14-bit jog wheel counter decoder. This is a generic
// counter: the device transport, specific mapping, and LED feedback are not
// implemented here and require physical controller profiles.
class JogCounter14 final {
public:
  struct Movement final {int delta;double ticks_per_second;};
  [[nodiscard]] std::optional<Movement> observe(unsigned count,std::uint64_t mono_ns)noexcept{
    if(count>=16384)return std::nullopt;
    if(!initialized_){
      initialized_=true;previous_=count;previous_ns_=mono_ns;return std::nullopt;
    }
    if(mono_ns<=previous_ns_)return std::nullopt;
    int delta=static_cast<int>(count)-static_cast<int>(previous_);
    if(delta>8192)delta-=16384;
    if(delta<-8192)delta+=16384;
    const auto dt=mono_ns-previous_ns_;
    previous_=count;previous_ns_=mono_ns;
    if(std::abs(delta)>512)return std::nullopt;
    return Movement{delta,1.e9*static_cast<double>(delta)/static_cast<double>(dt)};
  }
  void reset()noexcept{initialized_=false;previous_=0;previous_ns_=0;}
private:
  bool initialized_{false};
  unsigned previous_{0};
  std::uint64_t previous_ns_{0};
};
// An independent phase/quadrature direction tracker for an authorized line
// input. This is NOT a proprietary DVS absolute-position/timecode decoder.
class QuadratureDirection final {
public:
  struct Phase final {double rotations;int direction;double amplitude;};
  [[nodiscard]] std::optional<Phase> observe(float in_phase,float quadrature)noexcept{
    const double amplitude=std::hypot(static_cast<double>(in_phase),static_cast<double>(quadrature));
    if(!std::isfinite(amplitude)||amplitude<0.03||amplitude>2.0){
      locked_=false;return std::nullopt;
    }
    constexpr double pi=3.14159265358979323846;
    const double phase=std::atan2(static_cast<double>(quadrature),static_cast<double>(in_phase));
    if(!locked_){locked_=true;previous_=phase;return std::nullopt;}
    double delta=phase-previous_;
    if(delta>pi)delta-=2*pi;
    if(delta<-pi)delta+=2*pi;
    previous_=phase;
    if(std::abs(delta)>pi*0.75){locked_=false;return std::nullopt;}
    turns_+=delta/(2*pi);
    return Phase{turns_,(delta>0)-(delta<0),amplitude};
  }
  void reset()noexcept{locked_=false;previous_=0;turns_=0;}
private:
  bool locked_{false};
  double previous_{0},turns_{0};
};
} // namespace vector_audio
