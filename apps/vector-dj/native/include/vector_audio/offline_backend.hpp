#pragma once
#include "spsc_stereo_ring.hpp"
#include <array>
#include <cstddef>
#include <cstdint>
#include <stdexcept>

namespace vector_audio {
struct AudioSpec final {std::uint32_t sample_rate{48000}; std::uint32_t frames_per_buffer{256};};
using RenderFn = void(*)(StereoFrame*,std::size_t,void*) noexcept;

// Deterministic, dependency-free reference backend. It is NOT WASAPI or ASIO.
class OfflineBackend final {
public:
  explicit OfflineBackend(AudioSpec spec={}): spec_(spec) {
    if(spec_.sample_rate<8000||spec_.sample_rate>192000||!spec_.frames_per_buffer||spec_.frames_per_buffer>2048)
      throw std::invalid_argument("Unsupported audio specification");
  }
  void start(RenderFn callback,void* user) {
    if(!callback)throw std::invalid_argument("Missing audio render callback");
    callback_=callback;user_=user;running_=true;
  }
  void stop() noexcept {running_=false;}
  [[nodiscard]] bool running() const noexcept {return running_;}
  [[nodiscard]] AudioSpec specification() const noexcept {return spec_;}
  [[nodiscard]] std::uint64_t rendered_frames() const noexcept {return rendered_frames_;}
  bool pump(StereoFrame* destination,std::size_t frames) noexcept {
    if(!running_||!destination||frames>spec_.frames_per_buffer)return false;
    callback_(destination,frames,user_);
    rendered_frames_+=frames;
    return true;
  }
private:
  AudioSpec spec_{};
  RenderFn callback_{};
  void* user_{};
  bool running_{false};
  std::uint64_t rendered_frames_{0};
};
} // namespace vector_audio
