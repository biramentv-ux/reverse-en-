#pragma once
#include "offline_backend.hpp"
#include "callback_diagnostics.hpp"
#include <cstdint>
#include <atomic>
#include <string>
#include <vector>
namespace vector_audio {
enum class WasapiMode {shared,exclusive};
struct WasapiEndpoint final {
  std::wstring id;
  std::wstring name;
};
// Read-only Windows render endpoint inventory. Never opens a streaming device.
std::vector<WasapiEndpoint> list_wasapi_endpoints();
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
                        const std::atomic<bool>* run_flag=nullptr,const std::wstring& endpoint_id=L"");
} // namespace vector_audio
