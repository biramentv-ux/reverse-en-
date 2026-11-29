# VECTOR DJ: Visual QA, signed desktop release, iOS IPA and Traktor acceptance

## 1. 1536×864 reference: honest screenshot comparison

The reference is the user-provided 1536×864 image in the 29 November 2026 conversation.
Its target regions are recorded in `scripts/reference-visual-audit.mjs`: toolbar (y 0–36),
four-color waveform bank (36–251), decks/mixer (252–578), library (579–864).
The browser smoke test loads **actual demo audio** into four real decks, then captures
`reference-1536x864.png`, `reference-1024x768.png` and `reference-390x844.png`.
It reports layout checks and height displacement relative to the user image as
`referenceVisual` inside the existing `browser-acceptance.json` artifact.

**This is not 100% pixel identity.** Different audio waveforms, font rasterizers,
window chrome, library metadata, DPI and supported audio APIs all change pixels.
The CI gate asserts real elements, four lanes, left/right mixer and ordering;
a designer still must compare each PNG against the original source image.
The reference image is not in the public repository, so the CI does not pretend
to calculate an exact image diff against unavailable bytes. Pixel-level SSIM/MAE
must not be claimed until the reference is deliberately added to the test inputs
with matching viewport, fonts, waveform fixture and capture conditions.

## 2. Windows desktop Authenticode release

Existing `windows-installer-preview.yml` remains **unsigned** and publicly
testable without secrets. The manual `windows-signed-release.yml` workflow
requires `production-signing` environment approval and two protected secrets:

- `VECTOR_SIGNING_PFX_BASE64`: Base64-encoded organization-owned **code signing**
  .pfx certificate with private key (never include certificate in the repository).
- `VECTOR_SIGNING_PFX_PASSWORD`: Password for that PFX.

It builds the existing source with pinned dependencies, first validates the
**unsigned** package and every file hash, clones the verified staging directory,
checks code-signing Extended Key Usage and signs the VECTOR Electron executable,
the native WASAPI utility when present, and the Inno installer with SHA-256
Authenticode and timestamp. It verifies the installer and writes an attestation
with its SHA256, signer thumbprint and original unsigned manifest hash.

If a secret, certificate, timestamp or signature verification is unavailable,
the job **fails**. It does not silently upload an unsigned file as signed. Output
is a **release candidate**, not automatic GitHub Release publication, SmartScreen
reputation or clean Windows installation testing.

For a public Windows release: obtain the operator's trusted certificate, secure
environment approvals, run the manual workflow on `main`, inspect the attached
attestation, install/test on clean Windows 11 and Windows 10 machines and
verify uninstall/reinstall, audio device routing, MIDI and four-deck recording.

## 3. macOS native Electron signed/notarized candidates

Manual \`.github/workflows/macos-signed-release.yml\` packages the existing real Electron
UI for Apple Silicon \`arm64\` and Intel \`x64\`, signs the app with a protected
Apple **Developer ID Application** P12, submits each ZIP to Apple's notarization
service, staples the approval and verifies Gatekeeper/codesign before uploading
a release candidate. The signed result is a ZIP containing a notarized \`.app\`,
not a DMG/PKG installer or a verified macOS audio driver.

Protected \`production-signing\` secrets required:
- \`VECTOR_MAC_DEVELOPER_ID_P12_BASE64\` and \`VECTOR_MAC_DEVELOPER_ID_PASSWORD\`.
- \`VECTOR_MAC_NOTARY_KEY_P8_BASE64\`, \`VECTOR_MAC_NOTARY_KEY_ID\` and
  \`VECTOR_MAC_NOTARY_ISSUER\`.

The job has no unsigned fallback and never runs automatically from a PR. It
requires physical macOS audio/MIDI acceptance and a valid Apple notary response.
No successful signing/notarization is claimed until these secrets are supplied
and the workflow has actually completed.

## 4. iOS Xcode application and manually signed Ad Hoc IPA

Sources: `apps/vector-dj/mobile/ios/VectorMobile.xcodeproj`,
`VectorMobile/VectorMobileApp.swift` and
`apps/vector-dj/scripts/build-ios-assets.mjs`.

The new iOS source uses SwiftUI + WKWebView, with a local
`vectorstudio://app/studio/` asset scheme. The scheme handler only serves
files within the app's packaged `www` directory and does not expose a native
shell, arbitrary file system paths, microphones/cameras or a JS-native bridge.
The app offers two modes: full VECTOR web-interface view, and the existing
mobile remote controller. Web Audio, imported music, WebRTC, Web MIDI and service
workers **require real device testing** under this custom WebKit origin. A
successful simulator compilation does not certify their runtime behaviour.

`ios-mobile.yml` automatically bundles the audited static site and compiles
an **unsigned simulator .app**, with no Apple account required.
`ios-signed-release.yml` runs only manually on `main` in the protected
`production-signing` environment. It requires these GitHub secrets:

- `VECTOR_APPLE_DISTRIBUTION_P12_BASE64` and
  `VECTOR_APPLE_DISTRIBUTION_PASSWORD`.
- `VECTOR_APPLE_ADHOC_PROFILE_BASE64` and
  `VECTOR_APPLE_ADHOC_PROFILE_NAME`.
- `VECTOR_APPLE_TEAM_ID`.

The manual workflow imports an ephemeral signing identity and matching Ad Hoc
provisioning profile, builds an iPhone/iPad device archive, verifies the
CodeSign signature, then exports and hashes one signed `.ipa`.
**Ad Hoc IPAs install only on registered provisioned devices.** They are
not App Store releases or universal downloadable iOS installers. TestFlight
submission, App Store Connect rights, app review, notarization where needed
and release distribution remain independent steps. Without these credentials,
a signed IPA cannot be created.

### Current iOS PWA

Safari → Share → Add to Home Screen remains the least restrictive iOS route.
The existing PWA does not inherit ASIO, WASAPI, HID, the Windows native mixer
or Android device privileges. iPhone app design parity is separate from
feature parity.

## 5. Hardware: evidence-only certification

`docs/TRAKTOR_HARDWARE_ACCEPTANCE.json` is the authoritative model list.
`scripts/validate-traktor-hardware.mjs` checks it against the actual 18 NI
mapping pack IDs. The independent `hardware-acceptance.yml` workflow rejects
duplicate/missing models and false flags for **UNTESTED** or **IN_PROGRESS**.

All 18 devices currently remain **UNTESTED**. To mark a device `VERIFIED`:
- Use an authorized physical NI controller and record model, serial *redacted*,
  firmware, hardware revision, OS, interface/driver version and report date.
- Test actual MIDI input/shift/banks and rate, LED Note/CC or approved HID
  feedback as applicable, reconnection, timing, long-running set and recovery.
- Preserve a scrubbed JSON report in `docs/hardware-evidence/<id>.json`, note
  its SHA-256, and reference it from the corresponding evidence object
  (`kind:'physical-device'`, `reportPath`, `sha256`).
- Only after physical evidence review may the corresponding row gain a
  `VERIFIED` status. Source-only/simulator tests are never enough.

Special case: **S4 MK3** cannot be labelled as a standard MIDI-mode Plug & Play
controller. Separate audited HID protocol input and output acceptance remains
necessary for jog motor, LED and display support.

## 6. Operator checklists

| Gate | Automatically verifiable | Still requires real resources |
| --- | --- | --- |
| Desktop/tablet/mobile screenshot layout | Browser CDP screenshots + DOM metrics | Human pixel review using original reference and common fixtures |
| Windows signed candidate | Source hash, certificate EKU, Authenticode + SHA | PFX private key, isolated signing access, clean machine QA |
| iOS simulator | Xcode build, resource bundle | Physical iPhone, WKWebView Web Audio and app UX testing |
| Signed Ad Hoc IPA | Archive, code signature, export, checksum | Apple team, distribution key, provisioning, device UDIDs |
| Traktor mapping/hardware | Safe diagnostics + schema validation | Real NI console, firmware-specific HID/LED testing |
| macOS signed app candidate | Manual signed/notarized Electron ZIP workflow (not yet exercised) | Developer ID certificate, notarization key, physical acceptance; no DMG/PKG |
| Linux native package | Existing browser source only | Distribution-specific packaging/signing and audio QA |

No DNS changes are required for any of the above gates. There is no automatic
assertion that a Vercel URL has already been redeployed.

CLI:
```bash
node --test tests/reference-visual-audit.test.mjs tests/hardware-acceptance.test.mjs tests/release-readiness.test.mjs
node scripts/validate-traktor-hardware.mjs
node scripts/browser-acceptance.mjs
node apps/vector-dj/scripts/build-ios-assets.mjs
# macOS only (packaging, not signing):
node apps/vector-dj/scripts/package-macos.mjs --arch arm64
```
