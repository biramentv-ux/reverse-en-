# VECTOR DJ: Native Traktor Kontrol (NI) HID Input · Safe Operator Calibration

## Purpose and limits

The built-in **Hardware Lab → Native Instruments USB HID** now supports an
explicit, **opt-in local HID INPUT bridge** for consenting NI hardware owners,
including native-only models where standard Web MIDI is not available (such as
TRAKTOR KONTROL S4 MK3).

This is **not** a manufacturer-certified S4 MK3, X1, F1, S8 or MX2 factory
decoder, not a licensed NHL driver, and not HID display/LED/audio firmware
support. It does not automatically decipher unknown USB reports, flash
firmware, write HID output, install drivers, or claim full deck compatibility.

For devices supporting an official **MIDI mode**, prefer
`Connect MIDI → Guided MIDI Learn` followed by optionally trusted mapping and
the existing consented **MIDI LED Feedback** output profile. Native USB HID and
Web MIDI are separate protocols. NI Controller Editor can change MIDI layouts,
so never assume one universal set of Note/CC addresses.

## Manufacturer MIDI mode guidance

Consult the current Native Instruments
[Switching Your Controller To MIDI Mode](https://support.native-instruments.com/support/solutions/articles/69000880031-native-instruments-switching-your-controller-to-midi-mode)
page for firmware-specific buttons:

- S2 MK3 / S3: hold the left FLX button while connecting (requires current firmware).
- X1 MK1: SHIFT + HOTCUE; X1 MK2: SHIFT + both LOAD buttons;
  X1 MK3: SHIFT + menu button.
- S2 MK1/MK2: both SHIFT buttons.
- S4 MK1: SHIFT + BROWSE; S4 MK2: SHIFT + PREVIEW.
- F1: SHIFT + BROWSE; Z1 MK2: --- + menu; S5/S8/D2 use the vendor-listed
  SHIFT + BACK variation.

**S4 MK3:** do not guess a MIDI-mode key combination for this native HID
controller. The Mixxx documentation describes its audio device and HID
integration. VECTOR's native bridge is presently operator-calibrated only.

## Operator calibration workflow

1. Use a compatible secure desktop browser with WebHID, or the desktop client
   if its renderer grants HID permissions. Audio backend compatibility differs
   by operating system. No automatic permission request occurs.
2. Open MIDI → **HARDWARE LAB** → **Native Instruments USB HID** →
   **Choose NI HID device** and grant access to your own controller.
3. In the Electron desktop client, a **separate operating-system HID device
   chooser** appears after the in-app button. It lists only NI (0x17CC),
   AlphaTheta (0x2B73) and legacy Pioneer DJ (0x08E4) USB devices, defaults to
   **Cancel**, is restricted to VECTOR's local app origin, and never stores
   universal device grants. This is not an audio driver permission.
4. Export a local HID diagnostic JSON. **The first 128 input reports** are
   preserved (max 64 bytes per report) for analysis; additional real-time input
   reports continue to be routed but are *not* saved indefinitely. Nothing is
   uploaded automatically.
5. Measure report ID, bit position, polarity and, for jogs, a 16-bit wheel
   counter using real before/after HID reports. Never assume offsets from
   another NI model/firmware. Prepare a JSON profile below with your exact
   device **vendorId = 6092 (hex 0x17CC)** and measured **productId**.
6. Paste it into the **Calibrated NI USB HID profile JSON** box. Confirm
   **Arm NI native HID controls**. This is a new, explicit permission to
   execute local deck actions; WebHID permission alone is *read-only*.
7. Test Play, Cue, Sync, FX and SHIFT controls at zero master volume. For jog
   input, first start a supported native WAV audio session; otherwise jog
   routes will not apply. Test each direction very gently.
8. **Disarm** after testing. Hidden tab, USB disconnect and application
   shutdown also disarm and release held buttons. Inactive jogs schedule a
   neutral Scratch position and Scratch OFF after a short timeout.

### JSON schema (`vector-ni-native-hid-controls-v1`)

Required: `format`, `version: 1`, `vendorId: 6092`, an exact
`productId` (integer 0–65535), `buttons` (array, max 32), `jogs` (array,
max 4), and optional `shift`.

- Button: `reportId` 0–255, `byteOffset` 0–63, one-bit `mask`,
  `activeHigh` true/false, allowed `target` such as `deck.a.play`,
  `deck.a.cue`, `deck.a.sync`, `deck.a.cue1`, `deck.a.fx1.toggle`.
  `shiftTarget` is optional and requires a separately declared `shift`.
  First observed button status sets baseline without firing any action.
- SHIFT: one `{reportId, byteOffset, mask, activeHigh}` bit.
  Different targets are selected only when a *new* button press begins.
  Changing SHIFT during a held press cannot emit a duplicate action.
- Jog: `reportId`, `byteOffset` 0–62, `endian: "little"|"big"`,
  `target: "native.deck.a.scratchSpeed"`, integer
  `ticksPerSecond` 64–200000, `maxDelta` 1–32767, `idleMs` 80–500.
  The 16-bit *absolute counter* may wrap around. Profile calibration
  determines polarity and units; these settings are **not factory constants**.
  Reverse direction by changing the **calibrated counter orientation** or
  editing the source protocol adapter; this initial schema does not silently
  guess a direction flag. Drop outsized steps, restrict native updates to
  40Hz and neutralize Scratch after inactivity.
- Report bytes are local diagnostic input. Source and output message
  formats are independent. HID output reports, jog motor control, display and
  LED firmware packets are intentionally **not sent**.

Developer sample, **SYNTHETIC TEST DATA ONLY** (not a real S4 MK3 report
map; do not arm against physical equipment without measuring each value):

```json
{
  "format": "vector-ni-native-hid-controls-v1",
  "version": 1,
  "vendorId": 6092,
  "productId": 5920,
  "shift": {"reportId": 1, "byteOffset": 0, "mask": 4, "activeHigh": true},
  "buttons": [
    {
      "reportId": 1, "byteOffset": 0, "mask": 1, "activeHigh": true,
      "target": "deck.a.play", "shiftTarget": "deck.a.fx1.toggle"
    }
  ],
  "jogs": [
    {
      "reportId": 2, "byteOffset": 0, "endian": "little",
      "target": "native.deck.a.scratchSpeed",
      "ticksPerSecond": 1000, "maxDelta": 2000, "idleMs": 120
    }
  ]
}
```

## Existing functionality and missing production gates

- ✅ Read-only NI WebHID probe with explicit permission and bounded capture.
- ✅ VID/PID-locked local INPUT bit mapping for Play/Cue/Sync/PFL/Hot Cue/FX.
- ✅ Optional SHIFT layer, hold/release safety, manual arm/disarm.
- ✅ Calibrated NI 16-bit absolute jog counter → native WAV Scratch Speed,
  signed rotation, wrap detection, outlier rejection and idle Scratch OFF.
- ✅ Existing manual MIDI LED feedback with a confirmed output port.
- ⚠️ Manufacturer-specific native NHL/HID report layouts and motorized jog
  output remain unverified per controller/firmware.
- ⚠️ Native audio routing still depends on the existing actual audio device
  / driver backend. HID detection is **not** an ASIO/audio driver and does not
  prove access to controller channels or cue monitoring.
- ⚠️ Physical controller test, scratch latency, device disconnect recovery,
  displays, touch plates, shift LEDs, haptic jogs, audio routing and signed
  installers remain **release blockers** for professional coverage.

## Code and tests

`apps/vector-dj/public/controller-hardware.js`: parser, NI input bridge and
HID probe. `controller-hardware-ui.js`: operator consent panel.
`apps/vector-dj/tests/native-traktor-hid.test.mjs` and
`native-traktor-hid-ui.test.mjs`: synthetic HID profile validation, SHIFT,
button lifecycle, jog wrap/velocity/watchdog, 128-report capture cap and
UI arm/disarm/revocation.

```sh
node --test apps/vector-dj/tests/native-traktor-hid.test.mjs \
  apps/vector-dj/tests/native-traktor-hid-ui.test.mjs \
  apps/vector-dj/tests/controller-hardware.test.mjs \
  apps/vector-dj/tests/controller-hardware-ui.test.mjs
```

Electron desktop device authorization follows the documented
[Electron WebHID device selection API](https://www.electronjs.org/docs/latest/tutorial/devices).
Local desktop origin only; the chooser does not grant a permanent HID bypass.

External references:
[Native Instruments MIDI modes](https://support.native-instruments.com/support/solutions/articles/69000880031-native-instruments-switching-your-controller-to-midi-mode),
[Controller Manager / NHL HID distinction](https://support.native-instruments.com/support/solutions/articles/69000879471-how-to-use-the-controller-manager-in-traktor),
[Mixxx S4 MK3 HID/audio integration](https://manual.mixxx.org/2.7/en/hardware/controllers/native_instruments_traktor_kontrol_s4_mk3).
