# ORBIT DJ Studio — външни протоколи, лицензирани функции и хардуерна приемка

Проверка на 29 ноември 2026 г. Отнася се за \`biramentv-ux/reverse-en-\`.
ORBIT/VECTOR е независим продукт. Код, фабрични mapping-и, kits, DSP и музика на Native Instruments/iZotope/Beatport/Pioneer DJ **не** се представят като лицензирани или копирани.

## Източници и реално покритие

| Изискване | Текущо състояние | За потвърждение / законна интеграция |
|---|---|---|
| Stem Deck flavor A/B/C/D, tempo/cue/loop | **Частично**: независим 4-stem player, filter, send, solo/mute, но не е заместил Track Deck транспортите и няма пълен пер-дек FX/PFL sync | Единно състояние и PCM tempo/cue/loop, deck graph, seamless transitions, drift тест |
| iZotope RX separation и NI stem quality | **Няма лиценз**; съществува опционален независим потребителски ONNX разделител | Договор/SDK, тестове качество/артефакти/latency; не се преразпространява RX |
| DVS timecode | Експериментален DVS lab ≠ production DVS | Реален stereo phono interface, timecode винил, проверен decoder, calibration, 1h scratch/phase stress тест |
| CDJ HID/factory mappings | Няма потвърдени заводски HID профили | Vendor SDK/протокол, конкретни модели и firmware, реална hardware matrix |
| ASIO / external four-channel mixer | Browser stereo/split/dual routing ≠ Windows native 4+ ASIO | Steinberg GNU ASIO SDK е несъвместим с MIT-only проект без изрично отделяне/промяна на лиценза; за proprietary SDK следва отделна договорна проверка |
| Ableton Link peer tempo/beat | **Не е реализиран**. Имената Link и MIDI Clock не са синоними. | Ableton Link dual license GPLv2+ / proprietary; необходимо съвместимо лицензиране, native peer discovery и synchronization bridge |
| MIDI Clock | **Добавен реален Web MIDI Clock OUT**: FA/F8/FC (24 PPQN), избор на порт, ръчен BPM или opt-in следване на BPM от реално пуснат SYNC MASTER дек, opt-in Start/Stop, timestamp send. **Пасивен MIDI Clock IN**: измерен BPM след минимум 24 импулса. | Physical peer tests; outgoing clock в браузър може да се отклонява; **не** е beat-phase slaving / Link / true транспортна синхронизация |
| Оригинални 17 Pattern Player kits | Няма право за автоматично разпространение | Договор за sound packs или лицензирани собствени алтернативи; 4×16 pattern оригиналният VECTOR остава |
| Beatport абонамент и streaming | **Не е активен**; не се симулира login и не се теглят DRM потоци | Beatport Partner Company, предоставен API/OAuth streaming SDK, право за playback, subscription entitlement; Essential не включва DJ hardware/software integration |
| NI/iZotope Ozone Maximizer | Самостоятелен компресор ≠ Ozone DSP | Лиценз от притежателя на технологията или независимо валидиран master limiter; не се копират пресети/алгоритми |
| Точни NI FX алгоритми/пресети | Кандидатни независими DSP реализации, не bit-identical | Реално измерване със законно притежавано референтно приложение; лиценз за vendor assets при нужда |
| 60+ минути hardware/QA | CI е **без физическо устройство** | Разработчик с контролер, phono/DVS, 4+ audio channels, MIDI peer; отчет с actual latency/jitter/dropouts, build/firmware |

## Лицензи и SDK

- [Официална NI функционална таблица](https://www.native-instruments.com/products/traktor-pro/): описва функции, **не** дава право да се преразпространяват RX/Ozone/kits/FX ресурси.
- [NI Traktor Pro manual — Advanced Operation](https://docs.native-instruments.com/ni-tech-manuals/traktor-pro-manual/en/advanced-operation-of-traktor): Link, MIDI Clock, FX routing.
- [Ableton Link лиценз](https://github.com/Ableton/link/blob/master/LICENSE.md): GPLv2+ или proprietary license. Не вкарваме чужд GPLv2 код без преглед на съвместимостта с лиценза на проекта.
- [Steinberg developer SDKs](https://www.steinberg.net/developers/): ASIO има GNU и proprietary варианти. Съвместимостта се решава преди linking/разпространение.
- [Beatport Streaming условия](https://support.beatport.com/hc/en-us/articles/4412639493012-What-are-the-terms-of-use-for-Beatport-Streaming): DJ интеграциите са за Partner Company и съответен план. Не използваме чужди акаунти/ключове.
- [MIDI Association 1.0 message summary](https://midi.org/summary-of-midi-1-0-messages): Start FA, Timing Clock F8 ×24/quarter, Stop FC.
- [MDN Web MIDI](https://developer.mozilla.org/en-US/docs/Web/API/Web_MIDI_API): HTTPS, permission prompt и браузърна поддръжка.

## Реална MIDI Clock интеграция

- \`midi-connection.js\`: \`MidiClockOutput\` с timestamp scheduler, опашка + clear, BPM 40–300, stop on stall, unplug и browser background. \`MidiClockMonitor\` измерва входящите MIDI Clock времена с median и 24+ импулса.
- \`midi-ui.js\` и \`index.html\`: изрично Start/Stop с конкретно избран MIDI output, НЕ автоматично при свързване; read-only tempo monitor върху входа.
- \`midi-clock.test.mjs\`: протоколни кадри, 24 PPQN, tempo changes, early stop и disconnect safety.
- Всеки изход остава **OFF** след page load, reload, reconnection и browser resume. Няма SysEx и не се съхраняват MIDI credentials.
- \`vector-studio-shell-v24\`: новият UI се обновява през service worker. Няма нов външен ресурс в PWA или данни за физически устройства.

### Строги ограничения
MIDI Clock OUT е удобство за синхронизация, а не гаранция за sample-accurate sync. Не започвайте клубна сесия без тест с реален синтезатор/драм машина. Входният monitor **не управлява** deck A–D и не променя master clock. iPhone/Safari могат да нямат Web MIDI; бутонът остава изключен.

## Обективен QA протокол (без подмяна на факти)

За всяка хардуерна заявка трябва да има файл с:
\`commit SHA\`, OS, audio backend, brand/model/firmware, input/output device mapping, buffer samples, sample rate, \`p50/p95/p99\` one-way latency, MIDI clock jitter, 60-minute missing-pulse/dropout count, CPU/XRuns, DVS tracking error, performance видео/аудио и версия на драйвера.

**Минимални входни условия**: 60 минути без прекъсване, ръчно сравнение на tempo + phase при външен peer, 4 канала отделен звук, 4 stem roles mute/solo/filter/send, 2 часови източника и тест със suspend/resume/disconnect. Резултатът се обявява само като реално измерване, никога 100% паритет от source CI.

### Release gate

PR → Linux/Windows tests + Chromium → review → merge в main → еднозначен Vercel commit → HTTPS smoke на \`https://orbit-dj-studio.vercel.app/studio/\`. DNS и настройки на други проекти не се променят.
