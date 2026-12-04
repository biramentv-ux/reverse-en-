# FarsT Design System 2.0 — implementable component inventory

Canonical tokens: `apps/vector-dj/public/design-tokens.css`.
Reusable CSS patterns: `apps/vector-dj/public/studio-pro.css`.
The actual components reuse existing accessible DOM nodes and event handlers in `apps/vector-dj/public/index.html`. This is a **progressive enhancement**, not a new DSP or framework.

## Shipped component classes

| Class | Live instance | Contract |
|---|---|---|
| `.farst-ui-button` | `#audio-settings-button`, `#help-button` | Preserves click handlers and visible keyboard focus; pointer/touch-friendly sizing |
| `.farst-ui-panel` | `section.library` | Readable content and subtle visual separation from the four-deck performance area |
| `.farst-ui-field` | `#search` | Accessible native search control, consistent inset/focus |
| `.farst-ui-chip` | header `.version` | Status/edition metadata is never confused with a destructive action |
| `.farst-ui-meter` | available for metering views | Semantic decorative track only. Never replaces the actual `<meter>` or accessibility value. |

All classes are optionally reusable by future components. Existing independent `orbit`, `traktor`, `rekordbox` skins keep their original, separately scoped colors.

## Quality gates

1. **Never change element IDs** or replace live control DOM with visual mockups.
2. **Theme switch** preserves the same four `.play` button objects and the same library table.
3. **Contrast:** primary text >= 7:1 and secondary labels >= 4.5:1 against their semantic background, when a text/background pair is used.
4. **Keyboard:** native buttons, fields, selectors; visible `:focus-visible` outline. Preserve functional labels in Bulgarian/English.
5. **Reduced motion:** any nonessential transition disabled under `prefers-reduced-motion`.
6. **Touch:** priority controls at least 34px in desktop themes and target 44px in touch layouts. No new layout overflow at 390px.
7. **Offline:** no new PWA asset required; stylesheet additions reuse already cached `studio-pro.css`.
8. **Privacy:** screenshots use fresh headless profiles and synthetic/demo library only; CI artifacts never include real imported audio.

## Testing

- `node scripts/validate-design.mjs`
- `node --test tests/farst-design-v2.test.mjs tests/tracely-visual-bridge.test.mjs`
- `node scripts/browser-acceptance.mjs`: captures original, Traktor-inspired and rekordbox-inspired skins in desktop/mobile viewports and verifies token contrast + live controls.
- `node scripts/tracely-visual-bridge.mjs --report output/browser-acceptance/browser-acceptance.json --out output/browser-acceptance/tracely-visual-summary.json` creates a **local redacted** summary.
- Optional local OTLP upload: `TRACELY_KEY=...` plus `--upload`; only to localhost. Not enabled by default, not used from GitHub Actions.

This component inventory is authored by the FarsT team and includes no borrowed copyrighted graphics or licensed fonts.

## Next development stage
Stage 2 adds three persisted professional layout modes in [PRO_WORKSPACES.md](PRO_WORKSPACES.md), reusing the existing display control module and CSS assets.
