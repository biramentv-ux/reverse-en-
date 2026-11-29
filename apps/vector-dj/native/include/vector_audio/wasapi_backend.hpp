#pragma once
#include "offline_backend.hpp"
#include "callback_diagnostics.hpp"
#include <cstdint>
#include <atomic>
namespace vector_audio {
enum class WasapiMode {shared,exclusive};
struct WasapiReport final {
  std::uint32_t sample_rate{};
  std::uint32_t requested_buffer_frames{};
  std::uint32_t actual_endpoint_buffer_frames{};
  std::uint64_t frames_rendered{};
  std::uint64_t reported_stream_latency_us{};
  std::uint64_t event_timeouts{};
  std::uint64_t observed_late_events{};
  std::uint64_t cpu_p95_us{};
  std::uint64_t cpu_p99_us{};
  std::uint64_t cpu_max_us{};
  std::uint64_t callback_deadline_overruns{};
};
// Blocking event-driven Windows WASAPI output on the calling thread.
// Throws for unsupported float32 stereo devices and driver errors. No
// Electron/WebAudio hookup and no physical round-trip proof.
WasapiReport run_wasapi(AudioSpec spec,WasapiMode mode,std::uint32_t seconds,RenderFn render,void* user,
                        const std::atomic<bool>* run_flag=nullptr);
} // namespace vector_audio
