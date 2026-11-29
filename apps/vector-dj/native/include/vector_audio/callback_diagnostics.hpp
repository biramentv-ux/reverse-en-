#pragma once
#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <optional>
#include <stdexcept>
namespace vector_audio {
// Actual audio callback CPU service times and suspected deadline misses.
// NOT hardware ADC/DAC latency, NOT certified driver xruns.
class CallbackDiagnostics final {
public:
  static constexpr std::size_t bins=256;
  static constexpr std::uint64_t bin_us=100;
  CallbackDiagnostics(){for(auto& value:histogram_)value.store(0,std::memory_order_relaxed);}
  void record(std::uint64_t cpu_us,std::uint64_t budget_us,bool late_signal=false)noexcept{
    const auto bucket=std::min<std::size_t>(bins-1,static_cast<std::size_t>(cpu_us/bin_us));
    histogram_[bucket].fetch_add(1,std::memory_order_relaxed);
    callbacks_.fetch_add(1,std::memory_order_relaxed);
    if(budget_us&&cpu_us>budget_us)callback_overruns_.fetch_add(1,std::memory_order_relaxed);
    if(late_signal)late_signals_.fetch_add(1,std::memory_order_relaxed);
    auto old=max_cpu_us_.load(std::memory_order_relaxed);
    while(old<cpu_us&&!max_cpu_us_.compare_exchange_weak(old,cpu_us,std::memory_order_relaxed)){}
  }
  [[nodiscard]] std::uint64_t callbacks()const noexcept{return callbacks_.load();}
  [[nodiscard]] std::uint64_t callback_overruns()const noexcept{return callback_overruns_.load();}
  [[nodiscard]] std::uint64_t late_signals()const noexcept{return late_signals_.load();}
  [[nodiscard]] std::uint64_t max_cpu_us()const noexcept{return max_cpu_us_.load();}
  // Quantized histogram upper bound; last bucket saturates at 25.6 ms.
  [[nodiscard]] std::uint64_t percentile_us(double q)const noexcept{
    if(!std::isfinite(q)||q<0||q>1)return 0;
    const auto total=callbacks();
    if(!total)return 0;
    const auto target=std::max<std::uint64_t>(1,static_cast<std::uint64_t>(std::ceil(q*total)));
    std::uint64_t counted=0;
    for(std::size_t i=0;i<bins;++i){
      counted+=histogram_[i].load(std::memory_order_relaxed);
      if(counted>=target)return (i+1)*bin_us;
    }
    return bins*bin_us;
  }
private:
  std::array<std::atomic<std::uint64_t>,bins> histogram_{};
  std::atomic<std::uint64_t> callbacks_{0},callback_overruns_{0},late_signals_{0},max_cpu_us_{0};
};
// Offline correlation of an independently captured physical loopback signal.
// Never call this O(N * max_lag) function from a realtime audio callback.
struct LoopbackEstimate final{std::size_t lag_frames;double confidence;};
inline std::optional<LoopbackEstimate> estimate_loopback_lag(
  const float* reference,std::size_t reference_frames,
  const float* capture,std::size_t capture_frames,
  std::size_t max_lag_frames,double minimum_correlation=0.75){
  if(!reference||!capture||reference_frames<4||capture_frames<4||
     !std::isfinite(minimum_correlation)||minimum_correlation<=0||minimum_correlation>1||
     max_lag_frames>=capture_frames)return std::nullopt;
  double best=-1;std::size_t bestLag=0;
  for(std::size_t lag=0;lag<=max_lag_frames;++lag){
    const auto count=std::min(reference_frames,capture_frames-lag);
    if(count<4)continue;
    double dot=0,ref=0,cap=0;
    for(std::size_t i=0;i<count;++i){
      const double x=reference[i],y=capture[i+lag];
      if(!std::isfinite(x)||!std::isfinite(y))return std::nullopt;
      dot+=x*y;ref+=x*x;cap+=y*y;
    }
    if(ref<1.e-12||cap<1.e-12)continue;
    const double correlation=dot/std::sqrt(ref*cap);
    if(correlation>best){best=correlation;bestLag=lag;}
  }
  if(best<minimum_correlation)return std::nullopt;
  return LoopbackEstimate{bestLag,best};
}
inline double sample_latency_ms(std::size_t lag,std::uint32_t sample_rate){
  if(!sample_rate)throw std::invalid_argument("Sample rate cannot be zero");
  return 1000.0*static_cast<double>(lag)/static_cast<double>(sample_rate);
}
} // namespace vector_audio
