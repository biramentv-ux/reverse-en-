# VECTOR Native Audio (C++20): independent development module

Windows desktop Electron can control this native WAV engine through authenticated IPC. The native WAV transport remains **separate from the original Web Audio DJ deck clock** and is not a fully unified production engine.

## Delivered in this increment

- Four-deck mixer with fixed-capacity SPSC audio queues, per-deck gain/low-pass/PFL, a constant-power crossfader and separate logical master/cue buses.
- A four-stream mixer for user-supplied pre-separated stems, with mute/solo/gain. No AI separation model or weights are shipped.
- Monotonic 14-bit jog counter tracker and independent quadrature phase/direction diagnostic. No proprietary timecode algorithms.
- Allocation-free 100us-bucket render CPU-time histogram, callback overruns and suspected late endpoint events.
- Windows-only executable: real event-driven WASAPI Shared/Exclusive float32 stereo output, IAudioRenderClient, actual endpoint buffer frames, MMCSS request, stream latency as reported by the driver, and QueryPerformanceCounter callback timing.
- Linux/Windows synthetic native tests with CTest. A success does not certify physical controllers or sound cards.

## Build and run

Requires CMake 3.20+ and a C++20 compiler. At the repository root:

~~~sh
cmake -S apps/vector-dj/native -B native-build -DCMAKE_BUILD_TYPE=Release
cmake --build native-build --config Release
ctest --test-dir native-build -C Release --output-on-failure
~~~

Windows-only, on a machine with a compatible output device, and after opting in to outputting a quiet test tone:

~~~powershell
.\native-build\Release\vector_wasapi_probe.exe --shared --seconds=10 --rate=48000 --buffer=256
.\native-build\Release\vector_wasapi_probe.exe --exclusive --seconds=10 --rate=48000 --buffer=256
~~~

The probe refuses unsupported exact sample format/rate/mode instead of silently falling back. Its output is JSON: driver-reported stream latency and *CPU callback time* p95/p99/max. These are NOT physical ADC-to-DAC round-trip measurements or confirmed driver xruns.

## What is NOT finished

Electron-to-native engine IPC, production DSP use, ASIO, physical audio input capture, true per-device timebase sync, scratch transport/control surface drivers, full commercial DVS timecode decode, realtime AI separation, physical dropouts/loopback certification, full rekordbox XML fidelity and signed install/updates are not yet delivered.

No Steinberg ASIO SDK or proprietary model weights, timecodes, vendor binaries or logos are bundled. ASIO source and redistribution terms must be reviewed before any licensed integration.

Read the acceptance matrix at docs/NATIVE_REALTIME_HARDWARE_20261129_BG.md.


## Electron native WAV integration (PR #36)

On Windows, File > Play 1-4 native WAV decks (WASAPI beta) starts up to four authorized, user-selected 48 kHz stereo WAV files through the C++ SPSC/realtime mixer and WASAPI Shared output. This is a separate opt-in Windows desktop playback path, not production scratch/transport parity. Read docs/ELECTRON_NATIVE_WASAPI_BG.md for verification gates and limitations.

## Additional experimental capabilities (PR #41)

Opt-in **licensed external SDK** ASIO 48 kHz stereo test-tone callback (not a production DJ backend), genuine disk-buffered reverse WAV scratch (non-real-time decoding, safe FIFO transition), user-armed generic quadrature REL input controlling native signed speed, and SHA-256/rights-JSON verification before WebGPU/WASM ONNX inference. See docs/NATIVE_ASIO_SCRATCH_DVS_AI_BG.md for exact limitations, build flags and hardware acceptance criteria.
