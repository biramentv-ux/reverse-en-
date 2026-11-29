#pragma once
#include <array>
#include <atomic>
#include <cstddef>
#include <cstdint>
#include <type_traits>

namespace vector_audio {
struct StereoFrame final {float left{},right{};};
static_assert(std::is_trivially_copyable_v<StereoFrame>);

template <std::size_t Capacity>
class SpscStereoRing final {
  static_assert(Capacity >= 2 && (Capacity & (Capacity-1))==0, "Capacity must be a power of two");
public:
  SpscStereoRing()=default;
  SpscStereoRing(const SpscStereoRing&)=delete;
  SpscStereoRing& operator=(const SpscStereoRing&)=delete;

  std::size_t write(const StereoFrame* source,std::size_t frames) noexcept {
    if(!source || !frames)return 0;
    const auto w=written_.load(std::memory_order_relaxed);
    const auto r=read_.load(std::memory_order_acquire);
    const auto available=Capacity-static_cast<std::size_t>(w-r);
    const auto count=frames<available?frames:available;
    for(std::size_t i=0;i<count;++i)buffer_[(w+i)&(Capacity-1)]=source[i];
    written_.store(w+count,std::memory_order_release);
    if(count<frames)overflows_.fetch_add(1,std::memory_order_relaxed);
    return count;
  }
  std::size_t read(StereoFrame* output,std::size_t frames) noexcept {
    if(!output || !frames)return 0;
    const auto r=read_.load(std::memory_order_relaxed);
    const auto w=written_.load(std::memory_order_acquire);
    const auto ready=static_cast<std::size_t>(w-r);
    const auto count=frames<ready?frames:ready;
    for(std::size_t i=0;i<count;++i)output[i]=buffer_[(r+i)&(Capacity-1)];
    read_.store(r+count,std::memory_order_release);
    for(std::size_t i=count;i<frames;++i)output[i]={0.0f,0.0f};
    if(count<frames)underruns_.fetch_add(1,std::memory_order_relaxed);
    return count;
  }
  // Consumer-only discard. Called by the audio render callback after a
  // command-thread request; producer must wait for the acknowledged token
  // before writing samples from a new timeline position.
  void discard_pending() noexcept {
    read_.store(written_.load(std::memory_order_acquire),std::memory_order_release);
  }
  [[nodiscard]] std::uint64_t overflows() const noexcept {return overflows_.load(std::memory_order_relaxed);}
  [[nodiscard]] std::uint64_t underruns() const noexcept {return underruns_.load(std::memory_order_relaxed);}
  [[nodiscard]] std::size_t capacity() const noexcept {return Capacity;}
  [[nodiscard]] std::size_t buffered() const noexcept {
    const auto w=written_.load(std::memory_order_acquire);
    const auto r=read_.load(std::memory_order_acquire);
    return static_cast<std::size_t>(w-r);
  }
private:
  alignas(64) std::array<StereoFrame,Capacity> buffer_{};
  alignas(64) std::atomic<std::uint64_t> written_{0};
  alignas(64) std::atomic<std::uint64_t> read_{0};
  std::atomic<std::uint64_t> overflows_{0},underruns_{0};
};
} // namespace vector_audio
