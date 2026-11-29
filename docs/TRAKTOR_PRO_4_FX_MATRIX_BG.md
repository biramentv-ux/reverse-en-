> **Актуализация на пълния каталог (2026-11-29):** [Продуктовата таблица на Native Instruments](https://www.native-instruments.com/products/traktor-pro/) изрично показва **43 Available Effects + 9 Mixer/Channel Effects**. [Онлайн Effect Reference](https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/effect-reference.html) описва подробно само **31 Deck FX**. VECTOR вече има **43 selectable Deck FX + 9 Mixer FX**, но **12-те допълнителни** са реконструирани чрез [NI статия за Filter:92](https://www.native-instruments.com/blogs/blog/how-to-use-mix-effects-with-traktor) и [исторически списък от Traktor MIDI mapping community](https://maps.djtechtools.com/mappings/8878), както и [Macro FX описания от DJ TechTools](https://techtools.zendesk.com/hc/en-us/articles/202165534-NEW-MACRO-FX). Те са **кандидати за съответствие, не е потвърдена еднаквост с FX selector на актуалния Traktor Pro 4**. Това са самостоятелни VECTOR DSP approximations, не NI sound-identical реализации.

# VECTOR DJ — Traktor Pro 4 FX: официална матрица и реална браузърна интеграция

> **Статус:** самостоятелен FX engine на VECTOR, инспириран от документите на Native Instruments. Имената се използват като **фактическа функционална справка**, не като знак за одобрение или лицензиран Traktor плъгин. **Оригиналният код/алгоритми/пресети/графичен дизайн на Native Instruments не са копирани.**

## Официални източници (проверено на 2026-11-29)

- [Native Instruments — Traktor Pro Effect Reference](https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/effect-reference.html): официални Deck FX имена, Single параметри и Group Mode.
- [Native Instruments — Basic Usage Tutorials / Mixer FX](https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/basic-usage-tutorials.html): 8 избираеми Mixer FX плюс Filter.
- [Native Instruments — Traktor Overview](https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/traktor-overview.html): Single / Group / Pattern Player, четири FX Units.
- [Native Instruments — Preferences / Effects](https://docs.native-instruments.com/ni-tech-manuals/traktor-pro-manual/en/preferences): 4 FX Units, Insert / Send / Post-Fader routing.

## Вграден в VECTOR браузърен сигнален път

```text
Deck A/B/C/D → existing EQ & filter → legacy Echo / Room
             → VECTOR FX 1 → VECTOR FX 2 → VECTOR FX 3
             → VECTOR Mixer FX → level → master / recorder
                                  ↘ cue/PFL bus
```

- **Single FX:** активен FX1, допълнителните FX2 и FX3 се изключват.
- **Group FX:** три последователно свързани ефекта с отделни параметри и Wet/Dry.
- **Mixer FX:** един независим последователен ефект с Amount, ON и избор измежду девет позиции.
- Всеки от четирите дека има собствена FX chain, която минава и през Master, и през CUE/PFL. Буферните ефекти се изпълняват в **AudioWorklet**.
- Отделни MIDI-targets за ON, Dry/Wet, три параметъра на всеки слот и Mixer Amount/ON на всеки дек.
- Старите Echo/Room ефекти се запазват за обратна съвместимост.

**Това не е същото като четирите глобални Traktor FX Units** със свободно разпределение Insert / Send / Post-Fader между дековете. В тази версия всеки дек има собствена процесорна верига.

## Официален Deck FX каталог: 31 позиции

| № | Native Instruments FX name | Официални Single параметри (ключови) | VECTOR алгоритъм / статус |
|---:|---|---|---|
| 1 | Delay | FILTER, FEEDB, RATE; FRZ / SPRD | Stereo-подобен Web Audio delay + feedback/filter; Freeze/Stereo Spread още не са идентични |
| 2 | Reverb | HP, LP, SIZE, FRZ | Convolver + filter; freeze/room-size не са идентични |
| 3 | Flanger | SPRD, FEEDB, RATE | Audio delay + LFO; feedback/spread не са идентични |
| 4 | Flanger Pulse | SHAPE, FEEDB, AMNT | LFO approximation; няма peak-triggered envelope |
| 5 | Flanger Flux | FEEDB, PITCH, SPR | Непрекъснат Web Audio flanger; не е jog-specific |
| 6 | Gater | NOISE, SHAPE, RATE, MTE, STT | Beat-rate gate oscillator; допълнителните OFF/noise/stutter бутони липсват |
| 7 | Beatmasher 2 | GATE, ROT, LEN, WRP, REV | Реален AudioWorklet capture + loop/rotate; останалите switches и оригиналното поведение не са идентични |
| 8 | Delay T3 | FILTER, FEEDB, RATE, FRZ / FR.R | Tempo-sync delay variant; freeze/free-run switches липсват |
| 9 | Filter LFO | D/RNG, SHAPE, RES, RATE | Web Audio lowpass with LFO |
| 10 | Filter Pulse | SOFTEN, RES, AMT, P.SN / P.MD | LFO proxy; оригиналният peak-envelope detector още липсва |
| 11 | Filter | HP, RES, LP, BRJ / DJM | Cascaded highpass/lowpass; BRJ/DJM не са идентични |
| 12 | Filter:92 LFO | D/RNG, SHAPE, RES, RATE | Web Audio filter+LFO; няма Xone:92 circuit modeling |
| 13 | Filter:92 Pulse | SOFTEN, RES, AMT | LFO proxy; няма точен envelope response |
| 14 | Phaser | SPRD, FEEDB, RATE | Четири allpass филтъра с LFO |
| 15 | Phaser Pulse | SHAPE, FEEDB, AMNT | Phaser LFO proxy; peak-trigger not identical |
| 16 | Phaser Flux | FEEDB, PITCH, SPR | Modulated allpass phaser |
| 17 | Reverse Grain | PITCH, GRAIN, SPEED | AudioWorklet captured reverse grains |
| 18 | Turntable FX | AMNT, R.SPD, B.SPD; BRK / RCK / REW | AudioWorklet variable-speed/brake/rewind approximation |
| 19 | Iceverb | ICING, COLOR, SIZE; FRZ | Filtered convolution reverb; self-oscillation/freeze not identical |
| 20 | Reverb T3 | LP, HP, SIZE, FRZ | Filtered convolution reverb variant |
| 21 | Ring Modulator | AM-RM, RAW, PITCH | Audio-rate amplitude/ring oscillator 100–8371Hz |
| 22 | Digital LoFi | BIT, SMTH, SRTE, SPREAD | AudioWorklet **bit depth quantization + genuine sample hold**; SPREAD/SMTH not identical |
| 23 | Mulholland Drive | TONE, FEEDB, DRIVE | Nonlinear waveshaper + tone; unstable analog feedback topology not identical |
| 24 | Transpose Stretch | STRCH, GRNSZ, KEY | AudioWorklet grain/transpose approximation; not Elastique-grade |
| 25 | BeatSlicer Buffer | BUZZ, STYLE, PAT; GO / 2 BAR | AudioWorklet two-bar capture / slice patterns; not NI's 20 original patterns |
| 26 | Formant Filter | SHARP, TALK, TYP | Three Web Audio bandpass formants; vowels are approximations |
| 27 | Peak Filter | D/W, PUMP, EDGE, FREQ, KILL | Resonant peaking biquad; brickwall pump/kill not identical |
| 28 | Tape Delay | FILT, FBK, SPEED, FRZ / ACCL | Web Audio feedback delay; tape saturation/freezing absent |
| 29 | Ramp Delay | FILTER, DURATION, RATE; FRZ / FB+ | Tempo delay variant; rate-ramp interpolation not identical |
| 30 | Auto Bouncer | TRANS, BEND, PATTERN, X2 / ALT | AudioWorklet capture/repetition pattern approximation |
| 31 | Bouncer | TRANS, FILTER, SPEED, AUT / X2 | AudioWorklet buffer replay / variable-speed approximation |

**Контролите в UI**: единичните ефекти имат основните три контрола, Dry/Wet и ON. Част от оригиналните FX имат **допълнителни бутони**, повече параметри или сложни зависими настройки. Те **не са 100% паритет** и са описани като открити критерии, въпреки че всяка позиция минава през работещ DSP.

## Официален Mixer FX каталог: 9 позиции в UI

| Native Instruments Mixer FX | VECTOR DSP тип | Потвърждение |
|---|---|---|
| Filter | Cascaded HP/LP / bipolar-style response | Реално DSP, но не идентичен Filter модел |
| Reverb | Filtered convolution | Web Audio approximation |
| Dual Delay | Feedback delay | Web Audio approximation; stereo offset not identical |
| Noise | Generated noise + highpass | Генерира реален сигнал |
| Time Gater | Tempo-dependent gain oscillator | Web Audio approximation |
| Flanger | LFO-modulated delay | Web Audio approximation |
| Barber Pole | Phased modulation proxy | **Не** е пълен Shepard/pitch-illusion алгоритъм |
| Dotted Delay | Dotted-tempo feedback delay | Web Audio approximation |
| Modern Krush | Nonlinear distortion/waveshaper | Web Audio approximation |

## Статус на верификацията

| Проверка | Status |
|---|---|
| Source catalog 31 Deck FX + 9 Mixer FX | Добавен; съпоставен с официалния справочник |
| Настройки/параметри/групови слотове за четири дека | Реално програмирани UI контроли |
| Всички 31 + 9 избора изграждат аудиограф в **истински Chromium** | **PASS**, [browser run #46205086474](https://github.com/biramentv-ux/reverse-en-/actions/runs/46205086474) |
| Node unit DSP graph tests / buffer worklet tests | Автоматизиран CI; проверявай последния workflow за текущ commit |
| Измерване на различно DSP аудио в браузър | Специален тест, следи [Browser Acceptance workflow](https://github.com/biramentv-ux/reverse-en-/actions/workflows/browser-acceptance.yml) |
| Съвпадение с Native Instruments sound / freeze / exact rhythm patterns | **NOT VERIFIED / НЕ Е ИДЕНТИЧНО** |
| Hardware MIDI контролери, дълъг 4-deck сет с всички FX, analog dropout/latency | **NOT VERIFIED** |

## Acceptance за професионална FX еквивалентност

1. Реални dry/wet spectral сравнителни тестове и sweep/impulse response за всяко от 40 FX менюта.
2. Реализация и проверка на всички допълнителни Single FX бутони (Freeze, Reverse, Warp, Peak Mode, etc.) и оригиналните времена/степени на параметрите.
3. Пълни 4 глобални FX Units, assignment A/B/C/D, Insert, Post-Fader, Send, chain order и Pattern Player.
4. 60-минутен set с 4 Deck, Group FX и Mixer FX при 44.1/48/96 kHz, без клипване, NaN, AudioWorklet underrun и измерен latency budget.
5. Потвърждение на MI‌DI/HID mapping върху реален DJ контролер, track state save/load, presets, crash recovery, kiosk/PWA offline.
6. Физически Chrome/Edge/Firefox/Safari acceptance. Browser API ограниченията за ASIO/DVS остават отделни.

**Definition of Done:** текущото „31/31 имена в каталога“ не означава „31/31 sound-equivalent effects“. Когато такова качество е доказано, статусът може да се промени по обективна матрица, не с маркетингово обещание.

## Допълнение: 12-те ефекта извън подробния NI онлайн справочник

NI обявява точно **43 Available Effects**, но съществуващият NI Effect Reference подробно изброява 31. За да разрешим източниковото несъответствие, добавихме следните **12 исторически съпоставени кандидата**. Пълната верификация на техните имена, поредност и параметри трябва да се проведе в текуща лицензирана инсталация на Traktor Pro 4.

| Ефект, историческо име | Източник на името | VECTOR DSP (неофициална интерпретация) |
|---|---|---|
| Filter:92 | Статия от Native Instruments + стар Traktor FX selector | Cascaded highpass/lowpass с резонанс; не копира Xone:92 |
| Wormhole | DJTechTools исторически Macro FX | Filter + drive + tempo delay + LFO |
| LaserSlicer | DJTechTools | AudioWorklet slices/beat repeat |
| GranuPhase | DJTechTools | Allpass/filtered delay, rate LFO |
| Bass-o-Matic | DJTechTools | AudioWorklet triplet beat slicing |
| PolarWind | DJTechTools | HP filter, modulation, short echo |
| EventHorizon | DJTechTools | LP filter + feedback echo + drive |
| Zzzurp | DJTechTools | Bandpass, drive, fast LFO, delay |
| FlightTest | DJTechTools | Resonant notch + tempo delay |
| Strrretch (Slow) | DJTechTools | AudioWorklet slow grain repetition |
| Strrretch (Fast) | DJTechTools | AudioWorklet accelerated grain repetition |
| DarkMatter | DJTechTools | LP filter + heavy distortion + delay |

Върху историческите **Macro FX** има един основен `MACRO` контрол (другите два са неактивни), плюс VECTOR Wet/Dry и ON. Original DSP звученето и всички типични NI one-knob macro криви **не са идентични**. При Update не се приема „43/43 NI parity“ без реални audit и акустични тестове. Към тези 43 Deck имена се прибавят отделно 9 Mixer/Channel FX позиции.

## Актуализация: четири глобални FX Units (2026-11-29)

Реализирани са **четири глобално конфигурирани FX Units с независими A–D assignment матрици**, реални **Insert pre-fader** и **Post-Fader** пътища и **Internal AUX wet-only return**. За разлика от Native Instruments, вътрешният AUX **не е** режим External Mixer Send с физически хардуерен send/return. FX1–4 са обхванати от localStorage JSON presets, бинарен backup/restore и MIDI mapping. Поддържат `Single`/`Group` и избират от 43 Deck FX кандидата. **Pattern Player, хардуерен External Send и битово идентичен NI звук още не са реализирани.**

[Спецификация и ограничения на архитектурата](FOUR_GLOBAL_FX_UNITS_BG.md) · [Chromium 17/17 с measured FX route](https://github.com/biramentv-ux/reverse-en-/actions/runs/46206580684).
