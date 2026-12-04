# Coding-agent instructions: FarsT AI Pro design work

Read [DESIGN.md](DESIGN.md) before touching UI files. It defines the **appearance contract**; this file defines the **development contract**. Scoped design references live in `docs/design/`.

## Scope and guardrails
- Apply UI changes to `apps/vector-dj/public/` and source tests only. Never edit built snapshots in `apps/vector-dj/dist/`.
- **Do not edit** DSP, realtime/audio/native, DVS decoder, MIDI routing, or persistent libraries as part of a design-only change.
- Preserve existing selectors, element IDs, data attributes, command handlers, accessibly labelled controls and transport state. Theme switches must not instantiate AudioNodes, disconnect MIDI, reset cues, or reload tracks.
- Prefer original semantic `--farst-*` tokens over copied brand CSS values. Retain the three existing `data-dj-skin` values: `orbit`, `traktor`, `rekordbox`.
- Never import or hotlink external brand assets or fonts. Inspect every individual external `DESIGN.md` license before reusing text.
- A visual screenshot resemblance is a *reference target*, never a declaration of 100% functional parity.

## Acceptance checklist
1. Run `node scripts/validate-design.mjs`.
2. Run `node --test apps/vector-dj/tests/design-contract.test.mjs` and relevant UI suite.
3. For layout, CSS and markup changes, run `node scripts/browser-acceptance.mjs` on a machine with headless Chromium; inspect the emitted PNGs in `output/browser-acceptance/`.
4. Check 1536×864, 1024×768, 390×844, all three skins, reduced-motion and high-contrast preferences; keyboard/ARIA affordances must remain.
5. GitHub Actions: `design-contract.yml` must succeed; `browser-acceptance.yml` must succeed for runtime UI changes. Artifacts are diagnostic screenshots, **not** pixel-diff proof.
6. If physical controller/hardware QA was not run, state that explicitly; do not infer it from screenshots.

## Safe sequence
Define/adjust design document → add or reuse token → change a small group of CSS selectors → write an assertion → run browser acceptance → review screenshots → update PR with evidence. Avoid sweeping redesign commits.

## Design System 2.0 additional gates
Read [docs/design/COMPONENTS.md](docs/design/COMPONENTS.md) before inventing or changing UI primitives. Preserve original DOM identity and attributes.

Required:
- `node scripts/farst-design-v2-check.mjs`
- `node --test tests/farst-design-v2.test.mjs tests/tracely-visual-bridge.test.mjs`
- For UI changes, real Chromium screenshots at both desktop/mobile sizes for all three skins.
- Tracely exports are locally **opt-in**. No keys, music, screenshots or assertion messages may leave the device.
