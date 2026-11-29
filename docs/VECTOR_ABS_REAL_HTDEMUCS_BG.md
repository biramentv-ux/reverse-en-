# VECTOR-ABS-1 and measured HTDemucs baseline · 29 Nov 2026

## 1. Original absolute-position timecode (DVS beta)

This is an **independent new control-media protocol**, not a decoder for Serato Noisemap, Traktor or Pioneer DJ/re​​kordbox control records, not xwax GPL implementation and not permission to copy proprietary recordings.

- Sampling: **48,000 Hz stereo**; left and right are 90-degree quadrature.
- Carrier: each timecode symbol is exactly **48 samples at 1x**. Bit 0 uses two sinusoidal cycles per symbol (2 kHz at 1x); bit 1 uses four cycles (4 kHz at 1x).
- Frame: **16-bit sync 0xD35A, 32-bit media frame counter, CRC-8** (poly 0x07, initial 0xA7), MSB-first. One frame = **56 symbols = 2688 samples = 56ms**. Explicit maximum native mapped media position 3,600,000ms.
- Decoder: process stereo PCM **only in a separate browser Worker**, not the AudioWorklet callback. Both reverse and forward media bit ordering supported. Correlation checks and CRC8 filter bad/mono/clipped audio, two consecutive position packets establish lock. Fractional-symbol pitch hypotheses approximately ±15% and controlled reacquisition handle independent media speed.
- Actual absolute position: counter × 56 ms; position resolution is **56ms**, not sample accurate. Signed speed comes from physical received-packet spacing. Signals do not alter any audio deck unless the user selects **VECTOR ABS** and presses **ARM**. Absence of input, page hide, STOP INPUT, media invalidity or timeout stops native scrub. Captured PCM is kept in the client Worker and not routed to speakers/cue.
- Desktop bridge: checked ABS A 2800 -1.00 commands to the separately running native WAV deck. Rate-only changes alter a bounded ~512-frame scratch queue without a full seek; corrections larger than ~120ms cause a consumer-acknowledged FIFO flush. These are sample clock and transport controls, **not** proof of perfect musical phase synchronization or physical DVS calibration.
- Operates only when Web Audio capture is 48k stereo and native Electron bridge is present; browser-only version may monitor REL but cannot directly drive WASAPI.

### Generate custom media (48 kHz stereo PCM16)

From repository root:

    cd apps/vector-dj
    node scripts/generate-vector-abs.mjs --out C:\Temp\VECTOR-ABS-1-control.wav --seconds 60 --start-seconds 0

The command creates a new WAV without overwriting an existing file. Source synthesis never downloads commercial timecode. In a properly configured control system it can be played through a user-owned dedicated output/control-media chain; physical pressing/cutting a vinyl record and turntable handling **have not been tested**. Never route the high-frequency control tone to a public PA system.

Typical safe manual test:

1. Run the Windows native WAV application with one or more WAV music decks.
2. In **DVS INPUT LAB**, select a valid **stereo 48k line-in**, click START MONITOR and grant browser audio-capture permission.
3. Play the original generated timecode reference through a test loopback device into that line input (not a speaker).
4. Select **VECTOR ABS · ORIGINAL TIMECODE**, wait for two consecutive CRC-locked position packets and click ARM. Select the corresponding native deck first.
5. Test forward/reverse and STOP INPUT. Check that native audio never continues following stale speed after stop/dropout/hidden window.

Recorded reference media test signal is synthetic only. On-device latency, offset calibration, 60+ minute dropout soak, actual controller jog/touch and acoustic scratch quality are **not yet independently verified**. The streaming decoder's 56ms position grid and variable speed scheduling are engineering limitations.

## 2. Genuine HTDemucs ONNX inference and CPU/RAM QA

Source model is **MIT-labelled** single-file 4-stem HTDemucs from StemSplitio/htdemucs-onnx. It provides the exact application tensor interface [1,2,343980] → [1,4,2,343980], at 44.1 kHz and stem order drums,bass,other,vocals. Model file is **not** checked into GitHub or bundled in Windows installer.

- Fixed model revision: d54ed9eb60e258ea82131c6ee14578628816456a
- Model: htdemucs_fp16weights.onnx (~166 MB)
- Pinned file SHA-256: d05c269d0178d2a72ad484b10b11dd370193fc923201c3b27a99f848745db70a
- Model card: https://huggingface.co/StemSplitio/htdemucs-onnx
- Built-in local model declaration for browser UI: docs/HTDEMUCS_REFERENCE_ATTESTATION.json
- Program: apps/vector-dj/scripts/benchmark-real-stems.py
- GitHub Actions: .github/workflows/real-stems-model-benchmark.yml

### First actual GitHub Actions run, CPU only

GitHub Actions run: https://github.com/biramentv-ux/reverse-en-/actions/runs/46252120590

Verified SHA-256-pinned actual model weight download, ONNX Runtime CPU inference (not mocked), 7.8-second stereo 44.1k synthetic test audio.

| Measured metric | Result |
| --- | --- |
| Model load | **3.8819 seconds** |
| Actual inference | **3.1317 seconds** |
| Real-time factor | **0.4015** |
| Peak process RAM | **4,283.55 MiB** |
| Process GPU VRAM | **Not measured / null** |
| Mix reconstruction error relative to signal | **−29.453 dB** |
| Synthetic-only SI-SDR drums / bass / other / vocals | **16.696 / 30.814 / −0.305 / −15.578 dB** |

**Critical:** The four reference stems were mathematically generated test signals, **not real licensed music samples or MUSDB18 references**. The above SI-SDR figures are synthetic smoke-test metrics, **not** evidence of professional music stem quality. Real licensed reference multitracks with original mix are needed to establish practical musical separation quality. On this runner **no CUDA GPU or per-process VRAM reading was available**. CPU peak RAM is not GPU VRAM.

### Run on RTX 3090, with actual process VRAM where supported

Install a suitable NVIDIA driver/CUDA runtime and ONNX Runtime GPU that exposes CUDAExecutionProvider. Copy the previously SHA-256-verified model to an offline local path, then run:

    python -m pip install onnxruntime-gpu==1.22.1 numpy==2.2.6 psutil==7.0.0 soundfile==0.13.1
    python apps/vector-dj/scripts/benchmark-real-stems.py --model C:\Models\htdemucs_fp16weights.onnx --provider cuda --report C:\QA\htdemucs-3090-cuda.json

The benchmark **fails** rather than silently falling back if CUDA provider is unavailable. It reports CUDA VRAM only if the installed NVIDIA driver and nvidia-smi expose a compute-process memory reading. Windows WDDM may hide per-process VRAM, so the report must state null rather than invent a value.

For independent song quality, supply legally usable actual stereo 44.1k reference WAV files:

    python apps/vector-dj/scripts/benchmark-real-stems.py --model C:\Models\htdemucs_fp16weights.onnx --provider cuda --mixture C:\QA\mix.wav --references C:\QA\reference-stems --report C:\QA\measured-quality.json

The reference folder must contain drums.wav, bass.wav, other.wav and vocals.wav. The benchmark loads one 7.8-second sample of local source audio, and does **not** upload private audio to Actions or elsewhere; only aggregate metrics enter the local JSON. Do not publish unlicensed music.

## 3. Remaining release gates

- Proprietary/vendor media timecode decoder and hardware qualification are separate from original VECTOR-ABS-1.
- Dedicated ASIO input/output backend with physically tested ADC→DAC roundtrip, p50/p95/p99, xrun/dropout and an actual unified native DJ transport remain unverified.
- Consistent production scratch at changing DJ platter accelerations, calibrated control-record input and near-zero drift have not been guaranteed.
- RTX 3090 CUDA inference and actual peak VRAM require a physically accessible GPU. User desktop device was offline at implementation time.
- Trusted Windows Authenticode signing still requires an operator-owned valid code-signing certificate.
- No DNS/production endpoint changes made.

**Do not advertise 100% complete commercial DVS or production music stem quality on this evidence.**
