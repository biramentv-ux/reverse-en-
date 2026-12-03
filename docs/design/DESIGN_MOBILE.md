# Mobile controller design

The mobile client at `apps/vector-dj/public/mobile.html` pairs with desktop via the existing WebRTC flow. It is not a native audio engine.

- Primary actions: connect, verify, transport, deck selection, gain/crossfader; hide secondary setup only behind explicit expandable controls.
- Keep connection, consent and active-deck status visible and screen-reader-readable.
- Use safe-area padding at display cutouts; avoid horizontal overflow at 320–430 CSS pixels.
- Touch targets aim for 44×44 pixels, with safe separation for Play vs Stop / Load vs Eject.
- Support portrait and landscape, dynamic viewport resize and reduced-motion preference.
- Deck colors must be supplemented by text labels and numeric state.
- Pairing credentials, offers and answers remain ephemeral and private; never include them in analytics or screenshot reports.
- Link the locally hosted `design-tokens.css` to share semantic tokens without changing the existing mobile control routing.

Validation: real Chromium 390×844 screenshot, manual touch/keyboard review, and physical iOS/Android device QA when available. Do not claim physical validation from emulator tests.
