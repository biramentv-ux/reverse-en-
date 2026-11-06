# VECTOR DJ: professional target, rekordbox 7 reference

The user goal remains a fully working independent professional DJ application. The current product version remains 0.1.0; changing the label to 7 would not establish feature parity.

## Preliminary musical-key benchmark (2026-11-06)

The first 12 filenames in lexical order from the independently annotated GiantSteps Key dataset were selected before analysis. All 12 two-minute MP3 previews matched the upstream MD5 checksums. Electron decoded and analyzed them: 2 exact key matches, 6 different suggestions and 4 abstentions, with no decode errors. Evidence: `output/key-benchmark-giantsteps/results.json`; selection and checksums are recorded in the adjacent manifest. The result is a small, non-random sample, not a dataset-wide accuracy estimate. The high error rate means the key estimator remains experimental; no candidate is saved without explicit user action. The source is https://github.com/GiantSteps/giantsteps-key-dataset, associated with Knees et al., ISMIR 2015. Audio previews are stored only in the benchmark output, not bundled with the application.

## Hot cue trigger and gate (2026-11-06)

A saved hot cue starts playback in TRIGGER mode. In GATE WHEN PAUSED mode it plays while held, then returns to the cue and pauses. New cue creation stays paused; shift-click clears it. Gate release is source-owned, supports pointer, keyboard and MIDI note release/disconnect, and does not undo an intervening seek. A synthetic MIDI/UI check of the packaged assets passed 17/17 (`output/packaged-hotcue-qa.json`); a separate real Electron mouse down/up check observed PLAYING while held and READY at 2 seconds after release (`output/packaged-gate-pointer.json`). No physical controller was tested. Behavior reference: https://cdn.rekordbox.com/files/20250718115648/rekordbox7.1.4_manual_EN.pdf, page 99.

## Separate stereo outputs (2026-11-06)

The Audio dialog can select distinct available master and headphone output devices without requesting microphone access. The master uses the Web Audio context destination; the headphone cue uses a MediaStream destination routed through an audio element. Output switches are serialized; cue starts muted, failures clean it up, device changes stop separate routing, and split output is muted before moving the master. These are two stereo device outputs, not multichannel channel mapping or an ASIO backend; timing may differ between devices.

A synthetic Electron capture showed the master 440 Hz signal and cue 880 Hz signal separated internally (`output/separate-output-qa.json`). A silent UI check loaded the independently packaged application's files and successfully selected two available devices, then returned to stereo (`output/packaged-dual-ui.json`). Neither test establishes audible physical routing, latency, drift or unplug behavior on actual hardware. The independent Windows package is `dist/windows-0.1.0-2026-11-06T13-53-39-551Z`.

## Key-estimator interpolation experiment (2026-11-06)

A log-parabolic FFT peak interpolation was selected using the original 12-record development subset, then evaluated against the next eight lexicographically selected GiantSteps records as a separate holdout; all files were checked against upstream MD5 hashes. Development: baseline 2 exact / 6 different / 4 abstentions; interpolation 3 / 5 / 4. Holdout: baseline 1 / 2 / 5; interpolation 2 / 3 / 3. These small sequential samples are not representative, and relative or adjacent keys are counted as different. Results are in `output/key-benchmark-giantsteps/variants-results.json` and `output/key-benchmark-giantsteps-holdout/variants-results.json`. Interpolation is now the default, but the estimator remains experimental and often wrong; no suggestion is saved without explicit application.

## Realtime analysis under internal audio playback (2026-11-06)

Electron 45.1.0 played a 440 Hz tone through a deck, mixer and recorder while six consecutive BPM and waveform analyses processed a three-minute stereo buffer. The recorded internal stream lasted 4.02 seconds; 20 ms windows had minimum RMS 0.0719 and no silent window below 0.003. The UI timer ticked during analysis. Evidence: `output/realtime-analysis-qa.json`; reproduce with `scripts/realtime-analysis-qa.cjs`. This is a brief synthetic test of the internal Web Audio recording path, not a hardware, long-duration or subjective dropout test.

## Packaged Windows verification (2026-11-06)

The linked-runtime Windows build `windows-linked-0.1.0-2026-11-05T22-52-24-851Z` started as a packaged application and served the current Beat Jump and multi-follower code. A separate Electron window loaded its QA page from the packaged application's local server: 15/15 synthetic MIDI/UI checks passed, including Beat Jump while paused and playing, beat sync and FOLLOW. Evidence: `output/linked-build-diagnostics.json` and `output/packaged-midi-qa.json`. This is not a physical controller or full desktop hardware acceptance. The build is unsigned and shares runtime files with its baseline via hard links; changing a shared runtime file affects both folders.

## Evidence boundary (2026-11-05)

110 Node tests pass. These include DOM emulation and scheduling doubles, not a hardware acceptance run. Memory authoring, shared track state, reload persistence and XML export have automated tests. The Windows package dated 2026-11-05T05-27-51-936Z was visually checked: load demo into A, save Memory Cue, edit start to 2.125 s, recall, observe READY and elapsed 00:02 with paused Play control. Evidence: output/memory-recall-desktop.jpg and output/memory-ui-evidence.json. The accessibility slider value remained stale at zero despite the visible position change; it is not used as exact-position runtime evidence. Audio rendering, saved loop playback and physical hardware acceptance remain open.

Official behavior reference for this iteration: https://cdn.rekordbox.com/files/20240509141437/rekordbox7.0.0_manual_EN.pdf . Saved memory cues and loops are recalled paused; Play resumes at the point or loops the saved region. No original binary has been analyzed or observed for this implementation.

## Remaining acceptance work

| Area | Required evidence before completion |
| --- | --- |
| Library/preparation | Real audio imports, persistent edits, search, nested playlists, metadata, BPM/key analysis and export/import against rekordbox |
| Memory/hot cues and loops | Creation/editing/deletion, persistence, hot loops, active loops, rendered recall and exact positions |
| Beatgrid/sync | Dynamic grids, continuous synchronization, long runtime and tempo changes |
| Performance | Four-deck real-file session, effects, sampler modes, recording, recovery and sustained load |
| Audio | Independent master/headphone devices, native device backend, latency and dropout measurements |
| Controllers | Named physical hardware, jog/scratch, feedback, reconnect and mappings |
| Device/library ecosystem | USB/CDJ export, supported library formats, PRO DJ LINK, actual device checks |
| Advanced features | Stems, DVS, streaming/cloud integrations and feature-by-feature acceptance |
| Delivery | Installer, upgrades, signed distribution, clean Windows validation |

The list is a working coverage ledger, not an exhaustive claim of rekordbox 7 parity. Full manual coverage and named supported hardware remain to be inventoried. Missing integrations must stay visible until implemented and verified.

## Reverse engineering environment

The REA doctor completed with failures: no registered analysis tools in this session, unsupported Node 25.9.0 for the installed latest REA, stale skill/registrations and missing native analysis engines. No configuration was changed and no analysis engine installed. These failures do not block development of the available source, but binary analysis remains unavailable.

No Cloud Environment status tool is exposed in this session; work is running in the local Windows workspace. No cloud execution or cloud readiness is claimed.

## Rendered memory audio (2026-11-05)

Two real Electron OfflineAudioContext checks pass through the actual mixer graph. A .1–.3 s memory loop from a .5 s source still renders its 440 Hz region at 1–1.5 s (amplitude .1033178, outside-region 880 Hz ~1.5e-16). Recalling a .5 s ordinary cue clears a prior loop: selected 880 Hz amplitude .102729, old 440 Hz .00000807, post-EOF tail zero. Evidence: output/memory-audio-verification.json. Reproduce with the workspace Electron runtime and scripts/check-memory-audio.cjs; the same checks are included on /qa.html. Offline rendering does not measure hardware latency or subjective quality.

Saved loops now show their boundaries in the deck. OFF no longer requires BPM; a regression test boots the actual app with a saved loop and missing BPM, starts playback and verifies that OFF replaces the looped source with a non-looped source. The previous full suite passed 110/110 before this additional test; the new regression also passes independently.
