# VECTOR native audio foundation (C++20)

This module is a **separately compiled native development component**. It is **not** currently connected to the VECTOR JavaScript audio graph, and it is not a WASAPI/ASIO driver.

## Design

- `include/vector_audio/spsc_stereo_ring.hpp`: fixed-capacity, power-of-two float32 interleaved stereo ring buffer. One producer and one consumer only; release/acquire atomics; the read path pads missing frames with silence; overflow and underrun counters. No heap allocations in push/pop.
- `include/vector_audio/offline_backend.hpp`: deterministic callback-driven backend with sample rate and block size configuration. It has no physical audio devices; it is a test scaffold for eventual WASAPI Exclusive/ASIO drivers.
- `tests/native_audio_test.cpp`: wraparound, stereo samples, overflow/underrun, zero padding, callback lifecycle and an accelerated simulation of 172,800,000 samples (one hour at 48 kHz). This is **not** an hour of real-time playback.

## Build and test (Windows/Linux)

From `apps/vector-dj` with CMake 3.20+ and a C++20 compiler:

```powershell
npm run qa:native
```

Or:

```powershell
cmake -S native -B native/build
cmake --build native/build --config Release
ctest --test-dir native/build -C Release --output-on-failure
```

The initial Linux Release build and one CTest suite passed in the development environment. Windows compilation and physical audio-driver run have not been checked.

## Acceptance boundary

The ring alone does not provide sample-rate conversion, effects, beatgrid scheduling, ASIO, WASAPI, synchronization across independent device clocks, low-latency cross-process IPC, or MIDI/HID. Integration with the existing Web Audio program and an actual Windows audio backend remains open.

Proposed physical targets, **not test results**: 48 kHz, 256 frames per processing block (~5.33 ms), input-output p95 roundtrip <=12 ms where feasible, zero logged xrun/dropout events over a real 60-minute run, and separately measured master/cue drift. See `../docs/PRO_ACCEPTANCE_GATES_BG.md`.

License-sensitive dependencies (e.g., ASIO SDK, third-party stem model weights) must be reviewed before distribution.
