# FarsT AI Pro: Stage 2 professional DJ workspaces

Design goal: original visual ergonomics, *no duplication of the four-deck audio graph*.

| User-selectable workspace | Why it exists | Live implementation |
| --- | --- | --- |
| Balanced | Ordinary practice / preparation | Existing original 4-deck + mixer + library layout |
| Performance | A continuous live set needs large waveforms and prominent transport | Existing deck displays are emphasized; library gets compact visual height |
| Library focus | Track discovery and preparation | Existing library table gets more vertical room and focus, while all 4 deck transports remain mounted |

These modes are **not** audio engine modes. They do not invoke `play()`, alter MIDI/DVS routes, modify track storage, reset cues or hide any of the four live decks. They work with each existing independent FarsT/Traktor-inspired/rekordbox-inspired skin and can be changed without a page reload.

## Implementation and compatibility

- Control: `#studio-workspace` in the existing `#studio-pro-display`, which is mounted by `apps/vector-dj/public/studio-pro-design.js`.
- Active mode: `body.dataset.studioWorkspace`, always one of `balanced`, `performance`, `library`.
- Persistence: **only the enum string**, in `orbit.studio.workspace.v1`, independent from legacy `orbit.studio.visual.v1` for density and contrast. Invalid / overlong storage is ignored.
- Locale: BG/EN labels are part of the existing first-party `i18n-bg.js` static pack.
- Presentation: `studio-pro.css`; the specificity includes the common library structure so it can override the existing Traktor/rekordbox skin stylesheet where intended.
- Do not use proprietary product imagery, fonts, icons, source code, trademarks or branding as assets.

## Acceptance

1. Select all 3 modes in each skin, including a loaded deck: the same Play/Cue controls, waveform canvases and library table **must remain connected**.
2. On desktop 1440×900, verify no horizontal overflow and meaningful differences in waveform and library sizing.
3. On 390×844, all modes must preserve transport visibility and adapt to the viewport.
4. BG/EN locale change and workspace change must preserve the current deck state.
5. Test `node --test apps/vector-dj/tests/studio-pro-design.test.mjs`, `node scripts/browser-acceptance.mjs` and inspect generated `farst-stage2-*.png` screenshots.
6. CI screenshot capture is *evidence of rendering*, not full color contrast certification or physical device acceptance. iOS/Android physical tests remain required.

Later enhancements: movable docked panels, persisted custom layouts with safe schema migrations, editable track list column presets, monitor-specific arrangements, hardware-controlled UI navigation.
