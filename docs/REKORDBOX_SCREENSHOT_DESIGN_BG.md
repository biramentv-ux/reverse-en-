# ORBIT DJ Studio: screenshot-driven rekordbox-inspired workspace

Date: 29 November 2026

The four user-provided rekordbox screenshots were used as layout and visual references only. This is an independent ORBIT/VECTOR interface; no vendor logos, screenshots, commercial assets, DSP implementations or proprietary software are bundled.

## Implemented views

| Screenshot | New view | Behavior |
| --- | --- | --- |
| 2-player performance with FX and collection | 2 PLAYER | Dark compact decks A/B, dense cue pads, original 4-channel mixer and library. C/D remain available below. |
| 2-deck vertical, center dual waveform | 2 DECK VERTICAL | Two read-only vertical mirrors of the real A/B overview canvases. Seek, cue and transport remain on the actual deck controls. C/D and mixer still accessible. |
| One-player EXPORT / timeline with marker list | 1 PLAYER · EXPORT | A selected foreground deck A/B/C/D with expanded actual waveforms, real memory-cue details and Hot Cues. Other decks and mixer stay visible and operational underneath. |
| Compact collection/browser and playlists | COLLECTION / SEARCH | Calls the existing Collection button, clears the actual search/BPM filters or focuses the existing search input. No fabricated library or playlists. |

The active foreground deck and view are validated, persisted only to browser localStorage and restored on reload. Visual state is scoped to the existing rekordbox-inspired skin, leaving ORBIT Pro, Traktor-inspired and VECTOR views unchanged.

## Safety and limits

- Switching view never creates, moves or reloads a deck, AudioNode, mixer or music track.
- Mirrored vertical waveforms are display-only. They are not independent transport or scratch controls.
- The existing real memory panel and pads remain the only cue/loop editing controls.
- The layout is independent visual inspiration, not official rekordbox software or feature parity.
- Browser/mobile CSS breakpoints preserve visible controls; dedicated physical-device testing remains necessary.
- No DNS changes, custom-domain changes, external runtime dependency or uploading of audio.
- PWA offline allowlist: 117 static assets, cache v30. Existing v0.9.0-beta.1 release stays immutable.

## Use

Open the studio, choose STYLE = rekordbox-inspired 7, then use the new 2 PLAYER / 2 DECK VERTICAL / 1 PLAYER · EXPORT tabs. FOCUS DECK selects the foreground transport for the one-player view. HOT CUES and MEMORY open the real active deck controls; COLLECTION and SEARCH use the existing local browser.

## Verification

New automated DOM acceptance covers view switching, preservation of original deck nodes, real action dispatch, persistence validation, cleanup, CSS scoping and manifest/service-worker consistency. CI must pass before merging or publishing a new release.
