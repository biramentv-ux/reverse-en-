# Tokens, layers and migration

Source of truth: `apps/vector-dj/public/design-tokens.css`. The file is bundled into GitHub Pages and the offline PWA shell, and also loaded by mobile UI. No external runtime dependency exists.

| Token | Meaning | Rule |
|---|---|---|
| `--farst-canvas` | Lowest-level workspace surface | Contrast against panels |
| `--farst-surface` | Panels | All-theme consistent semantic role |
| `--farst-raised` | Interactive / elevated surfaces | Distinct from background |
| `--farst-ink` | Primary text | Legibility over fidelity |
| `--farst-muted` | Secondary labels | Never hide essential status |
| `--farst-border` | Separators | Subtle but visible |
| `--farst-accent` | Active controls | Theme-specific, never sole state cue |
| `--farst-focus` | Focus ring | Keyboard-visible, high contrast |
| `--farst-critical` | Warnings / clipping | Use with text/symbol |
| `--farst-space-{1..5}` | 4 / 8 / 12 / 16 / 24px | Avoid arbitrary new spacing |
| `--farst-radius-sm/md` | 3 / 6px | Compact instrument geometry |

**Migration policy:** existing `--studio-*`, `--a`, `--b`, `--bg` and media-specific styles remain supported. New UI elements consume `--farst-*` tokens. Converting legacy CSS is a separate, screenshot-tested change, not a global replace.

**Skin policy:** `orbit` (original violet), `traktor` (warm amber), `rekordbox` (blue) differ through scoped accent tokens; legacy performance indicators retain existing deck colors.

**Quality:** required declarations and all skin scopes are asserted by `scripts/validate-design.mjs`; Chromium acceptance verifies token availability across themes without changing control identity.
