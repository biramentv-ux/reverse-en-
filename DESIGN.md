# FarsT AI Pro / VECTOR DJ — design contract

Status: canonical, original design direction. Applies to the browser studio, desktop shell, and mobile controller. See [AGENTS.md](AGENTS.md) for implementation gates.

## Product principle
An instrument, not a marketing dashboard. A DJ performing a set needs accurate state, immediately identifiable decks, readable waveforms, and predictable controls. Never trade transport accuracy, keyboard access, MIDI feedback, or audio latency for visual polish.

## Three distinct themes
- **FarsT / ORBIT** (`data-dj-skin="orbit"`): original flagship. Graphite/navy canvas, restrained violet highlights, high-contrast waveform lanes, four persistent deck identities.
- **Performance / Traktor-inspired** (`data-dj-skin="traktor"`): dense, squared controls, amber/blue deck indicators and compact FX/mixer. Visual inspiration only; do not copy trademarks, assets, fonts, icons, UI code or copyrighted screenshots.
- **Library / rekordbox-inspired** (`data-dj-skin="rekordbox"`): more pronounced blue highlights, high-density library and arrangement selectors, strong four-deck cues. No proprietary assets.

The themes **share functional DOM and transport state**, not separate audio engines. Switching a theme never unloads a track or writes MIDI mappings.

## Semantic tokens
The implemented source of truth is `apps/vector-dj/public/design-tokens.css`. Define colors by role, not by what another company calls them:

| Role | Token | FarsT default |
| --- | --- | --- |
| App backdrop | `--farst-canvas` | `#090d14` |
| Primary panel | `--farst-surface` | `#111823` |
| Elevated controls | `--farst-raised` | `#202a38` |
| Text | `--farst-ink` | `#f1f5ff` |
| Secondary text | `--farst-muted` | `#aebdd2` |
| Divider | `--farst-border` | `#364459` |
| Action | `--farst-accent` | `#ae7cfa` in original skin |
| Focus | `--farst-focus` | `#8dd5ff` |
| Destructive / clip | `--farst-critical` | `#ff6876` |

Also use defined spacing tokens (`--farst-space-1` through `--farst-space-5`) and radii. Existing `--studio-*` and `--bg` variables remain compatibility inputs until CSS migrations are separately tested. Do not blanket-replace legacy values.

## Layout and affordances
1. Order of priority: transport/waveforms → mixer/FX → performance pads → crate/library → secondary tools.
2. All four decks retain stable A/B/C/D identity through a skin, density, layout, and viewport switch. A loaded/playing deck never disappears without an explicit user layout choice.
3. Display continuous-state information (BPM, gain, elapsed/remaining time, beatgrid, cue, record, sync) in legible tabular numbers. Never rely solely on color.
4. Dense desktop layouts may use small labels, but critical controls require visible keyboard focus and accessible names. Touch mode aims for 44×44 CSS-pixel hit areas, or documented safe spacing/gesture alternatives.
5. Mobile is a paired remote, not a pretending-to-be-native full ASIO interface. Keep WebRTC permission and connection state obvious.
6. Prefer system font fallback including Cyrillic; never bundle unlicensed proprietary typefaces.
7. Respect `prefers-reduced-motion`; decorative motion must never mask live indicators.
8. No third-party CDN is required to load theme CSS.

## Design changes must be proved
- `node scripts/validate-design.mjs`: source docs, semantic token, build/offline manifest contract.
- `node --test apps/vector-dj/tests/design-contract.test.mjs`: fail-closed token assertions.
- `node scripts/browser-acceptance.mjs`: existing **real Chromium** desktop/tablet/mobile captures plus new theme/token/runtime stability gate.
- The CI workflow `design-contract.yml` validates documentation and static wiring; `browser-acceptance.yml` captures rendered PNGs.
- Pixel identity is **not** claimed. Review screenshot artifacts manually for clipping, contrast, waveform legibility, focus visibility and mobile overflow. Accept baseline changes only with a documented reason.

## Source and rights
`VoltAgent/awesome-design-md` is design-analysis reference material **only**, not a runtime dependency. We author our own tokens. Individual reference files may carry licenses different from the collection's MIT license. See [docs/design/REFERENCE_SOURCES.md](docs/design/REFERENCE_SOURCES.md).

## Theme-specific guidance
- [Original FarsT](docs/design/DESIGN_FARST.md)
- [Traktor-inspired](docs/design/DESIGN_TRAKTOR.md)
- [rekordbox-inspired](docs/design/DESIGN_REKORDBOX.md)
- [Mobile](docs/design/DESIGN_MOBILE.md)
- [Token mapping](docs/design/DESIGN_TOKENS.md)

## Design System 2.0 component layer
The first-party [component inventory](docs/design/COMPONENTS.md) defines reusable visual controls mounted onto existing functional DOM nodes. Shared component styling lives in the existing `studio-pro.css`; the original `design-tokens.css` remains the semantic palette. No extra PWA asset, software license or npm runtime dependency is introduced.

QA includes hermetic contrast tests, deterministic real Chromium capture of all three skins at 1440×900 and 390×844, and an opt-in local-only Tracely OTLP bridge with redacted metadata. The screenshots are **diagnostic**, not pixel certification.

## Phase 2 — live performance workspace presets
The Studio Pro display area now exposes three instant presentation modes: **Balanced**, **Performance**, **Library focus**. Their preference is independently persisted in \`orbit.studio.workspace.v1\`, while the existing density/contrast settings remain backward-compatible. All modes preserve the same four live deck nodes, mixer, media, MIDI handlers and library. Controls have BG/EN labels and full keyboard access; nothing is simulated.
