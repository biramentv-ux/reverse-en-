> **Ново: MIDI Clock v24** — добавен е opt-in Web MIDI изход и пасивно измерване на входящ MIDI Clock. Това не представлява Ableton Link или sample-accurate hardware verification. Подробности и всички отворени лицензни/хардуерни зависимости: [TRAKTOR4_LICENSED_HARDWARE_INTEROP_BG.md](TRAKTOR4_LICENSED_HARDWARE_INTEROP_BG.md).

# VECTOR DJ × Traktor Pro 4: функционална матрица (29 ноември 2026 г.)

Този документ различава реализирания изходен код от удостоверената съвместимост. VECTOR е **независим продукт**, без използване на NI изходен код, оригинални комплекти семпли, лога, собственически DSP или неподкрепени претенции за официална съвместимост.

## Официални източници

- [Traktor Pro 4 Product / Compare](https://www.native-instruments.com/products/traktor-pro/): до 4 дека, 43 Deck FX, 4 FX Units, 9 Mixer FX, 4 Pattern Player units, 17 sound kits, Remix Decks, Flexible Beatgrids, Stems, Ozone Maximizer, DVS.
- [Traktor Overview](https://docs.native-instruments.com/ni-tech-manuals/traktor-pro-manual/en/traktor-overview): FX Single/Group/Pattern Player режими, clock sync, volume/pitch/decay, sample/kit selection, deck assignment.
- [Advanced Tutorials](https://docs.native-instruments.com/ni-tech-manuals/traktor-pro-manual/en/advanced-usage-tutorials): step editing, beatgrid, Pattern Player.
- [Effect Reference](https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/effect-reference.html): описания за независими реализации.

## Какво е добавено: оригинален VECTOR Pattern Player

- **4 независими аудио единици × 16 редактируеми стъпки** с Play/Stop, BPM и настройка на ритъм.
- 3 **оригинални** аудио комплекта, 9 синтезирани ударни звука: kick, snare, clap, closed/open hat, tom, rim, shaker, cowbell. Не са 17-те лицензирани NI kits.
- Volume, Pitch от -12 до +12 полутона, Decay, избор на A/B/C/D deck и собствени pattern presets.
- Web Audio scheduling: 100 ms lookahead, обновяван през 25 ms. Ако избраният master deck възпроизвежда песен с beatgrid, се използват текущият BPM и фазата му; иначе работи ръчен BPM 40–300. Няма гаранция за Traktor-identical phase lock.
- Реалният звуков маршрут е през channel level / фейдър / crossfader и отделен PFL headphone send. Няма допълнителен master bypass.
- Настройките се валидират и съхраняват в browser localStorage; предвидено е безопасно спиране при Space, pagehide и background.
- Service Worker кешът v14 включва JS/CSS модулите, **но не кешира импортнати аудиофайлове**.

### Известни ограничения

Няма лицензирани NI звукови китове, native FX Unit Pattern mode-switch, официално Pattern Player ducking, NI Traktor preset import/export, точен continuous clock sync при tempo drift, Ableton Link, хардуерно проверен MIDI Clock peer sync и hardware validation. Browser throttling и буферната латентност не позволяват гаранция за безупречна работа при всеки драйвер или скрит таб.

## Матрица с приоритети

| Официална функция Traktor Pro 4 | VECTOR DJ код | Остава за независимо проверен паритет |
|---|---|---|
| Четири Track Decks, Loop, Hot Cues, Sync | Съществуващ browser engine | контролер, устойчива latency, real-device QA |
| 43 Deck FX и 9 Mixer FX | Оригинални approximations, част от имената исторически | звук 1:1 не е постиган; повече измервания |
| 4 Global FX Units + маршрутизиране | Работещ изходен код | hardware verification и USB controller mapping |
| Pattern Player (4 units) | **Добавен 4 × 16-step синтезатор** | 17 original kits, ducking, Pattern FX mode parity |
| EQ (6 модела) и Filter (3 модела) | **Добавени шест EQ профила и три активни биполярни филтърни модела** | акустично сравнение с NI и физически контролери |
| Stems и iZotope RX separation | Частичен four-stem stage, опционален ONNX | качество, бързодействие, NI RX лицензи |
| Flexible Beatgrids | Частично grid/dynamic regions | automated complex tempo analysis |
| Remix Decks / Remix Sets | **Добавен отделен Remix Grid 4 слота × 16 клетки**, аудио capture, JSON, quantize | не е NI Remix Deck mode, Remix Set (.trak) import, remix hardware mapping |
| Flux, Reverse и Scratch | **Добавени hold Flux Cue и реален reversed PCM от дек** | Flux за всички оригинални hotcue/loop операции, advanced jog/DVS |
| Playlist Favorites / Smart Playlists | **Добавен динамичен Smart Playlist AND/OR editor, import/export, пази правила локално** | NI proprietary library database и пълни Smartlist operators |
| Preview Deck | **Нов независим browser Preview Deck към headphone/PFL** | физически split/dual interface, latency и UI QA |
| Ozone Maximizer | **Добавен VECTOR Master Maximizer чрез Web Audio compressor** с Boost/Threshold/Character | НЕ е iZotope Ozone, няма true-peak oversampling |
| DVS / CDJ HID | Липсват потвърдени хардуерни тестове | timecode, phono, интерфейси и протоколи |
| External MIDI Clock / Ableton Link | Web MIDI Clock OUT (FA/F8×24/FC) и пасивен MIDI IN BPM монитор, но **не** е Link и няма автоматично фазово slaving | peer hardware QA, jitter, Link SDK лиценз и peer discovery |
| Beatport и streaming | Няма лицензирана интеграция | правни/технически ограничения |
| Windows, macOS, Linux | Electron и browser код | production installers и QA |
| iOS/Android | PWA source | реални мобилни тестове |

## Release gates

1. Unit/integration тестове на Windows и Linux, включително аудиомаршрути, стабилен pattern clock и задължителен stop.
2. Реален Chromium тест: четири дека, Pattern Player UI, съхранени настройки и измерен audio output чрез OfflineAudioContext.
3. Офлайн PWA тест, без user media в кеша.
4. Продължителен тест с физически DJ контролер, отделен Master/Cue интерфейс, 60 минути без dropouts.
5. Никога не твърдим 100% еквивалентност без независимо съпоставяне и физически измервания.

## Втори етап: независим Preview Deck

- Независим Preview AudioBufferSourceNode, transport Play/Pause/Stop/Seek и volume; **само към PFL/CueBus**, без master/recordBus връзка. Зареждането/слушането не заменя песните, транспортите, FX или sync на A–D.
- Локални аудиофайлове и собствените demo tracks; XML записи без свързан audio файл не могат да се възпроизвеждат. Съществуващите browser permissions и codec support продължават да важат.
- Пълният preview изисква split cable или два audio outputs в браузъра. При стандартен stereo master режим Preview съзнателно не е на master.
- Валидация на sample position и volume, защита срещу асинхронно остарели load заявки и Stop при затваряне на страницата. Звукът не се пази в Service Worker, а новите модули са в offline PWA shell v15.
- Node тестове за route/PFL, source voice, seek, липсващ XML audio и UI. Chromium acceptance проверява четири непроменени live дека плюс независими OfflineAudioContext рендери: силен headphone сигнал и нулев master сигнал.
- **Не се твърди** Native Instruments Preview Deck DSP или проверена работа с реален hardware cue interface.

## Трети етап: независими оригинални Traktor-inspired функции

### Remix Grid 4 × 16

- 64 истински AudioBuffer sample клетки в **отделен Remix Grid**; избор на channel A–D, One-shot, Loop и Gate, фрагмент до 30 секунди, реверс на семпъл, quantize OFF/¼/½/1/2/4 beats.
- В рамките на един от четирите слота се изпълнява само **една активна клетка**, новата прекратява предишната със затихване. Има отделни VOL/MUTE и PFL send, като няма direct master bypass.
- Задаване на клетки чрез местни audio записи в колекцията. Запазват се само metadata и reference в localStorage + JSON, **НЕ** audio payload; липсващ оригинален файл не може да се възпроизведе на друго устройство без повторно свързване.
- Няма оригиналните NI Remix Set формати, 4 независими Deck Type Remix Mode, sync/punch/FX subtleties или USB hardware controller mapping. За големи дълги аудиофайлове декодирането може да струва RAM.

### Flux и Reverse

- Четири отделни Flux-on/off контроли и Hold-Cue: часовникът съхранява виртуална начална позиция; при release се връща на мястото, където звукът би стигнал без временния jump.
- Hold Reverse: извлича до 8 секунди действително **реверсирана PCM аудиовълна**; оригиналното възпроизвеждане се приглушава. Release връща forward (или виртуалния Flux clock при включен Flux).
- Подходът е с Web Audio и НЕ е NI scratch engine. Reverse при Key Lock е изрично блокиран; няма пълно Flux поведение за всеки оригинален loop/hotcue/beatjump сценарий.

### Mixer

- Шест оригинални EQ профила със собствени честоти и Q: Classic, P600, NUO, Xone (включително 4-та HI MID лента), Z ISO, P800. Трите филтъра Ladder, Xone, Z управляват един/два истински biquad филтъра със стойност от -1 (LPF) до +1 (HPF), при 0 bypass в амплитудната характеристика.
- Усилването и откликът **не** са 1:1 Native Instruments, Pioneer, Allen & Heath или Ecler алгоритми; названията означават контролни профили по официалното ръководство.
- VECTOR Master Maximizer: независими Boost 0–12dB, compressor threshold -12...-0.3dB и два release/attack character режима. Използва съществуващия Web Audio limiter на **master/record bus**. Не е iZotope Ozone, няма true-peak oversampling, измерване LUFS или сертифициран brickwall ceiling.

### Smart Playlists

- Динамични AND/OR правила за Title, Artist, Genre, Album, Label, Comments, Key, BPM, Duration, Rating, Year, Favorite и Has Audio. За числови стойности: equals, notEquals, >=, <=, between.
- Строга проверка на schema, 1–8 rules, максимум 20 playlists, локално съхранение в браузъра и validated JSON import/export. Резултатът се преизчислява при промени в колекцията; crate destructive selection е ограничен до действително видимите редове.
- Не променя аудиофайлове или оригинални NI плейлисти.

### DVS и Ableton Link

**Все още не са имплементирани и не трябва да се рекламират като работещи.** Истинският DVS изисква real-input capture, калибрация, разпознаване на timecode/control vinyl, pitch/position decoding и jitter/latency тестове на физически phono интерфейс. Истинският Ableton Link изисква съвместим protocol peer, tempo/phase discovery през мрежата и app/native bridge. Вътрешният sync и MIDI-learn не са Ableton Link. Няма fake "Link" или fake "DVS" бутон.

### Официални източници

- https://docs.native-instruments.com/ni-tech-manuals/traktor-pro-manual/en/advanced-usage-tutorials
- https://docs.native-instruments.com/ni-tech-manuals/traktor-pro-manual/en/basic-usage-tutorials
- https://docs.native-instruments.com/ni-tech-manuals/traktor-pro-manual/en/preferences
- https://docs.native-instruments.com/ni-tech-manuals/traktor-pro-manual/en/advanced-operation-of-traktor
- https://docs.native-instruments.com/ni-tech-manuals/traktor-pro-manual/en/setting-up-traktor-for-scratch-control.html

### Release gates

Изискват се Node unit/DOM suites на Windows/Linux, действително Chromium аудио рендериране на Remix vs. master, работещ offline PWA cache v16 (86 строго allowlisted assets), тестове за gated pointer release, както и физическа DJ interface QA. Кодът сам не доказва 100% паритет.


## Инкремент: Stem Filter / FX Send + Waveform Controls (официална сверка, 29.11.2026)

### Официални нормативни функционални източници

1. [Native Instruments, Traktor Pro 4 product comparison](https://www.native-instruments.com/products/traktor-pro/): 4 дека, 4 waveform color modes, 43 ефекта, 9 Mixer FX, 4 Pattern единици, stems, Flexible Beatgrids, DVS, External Sync.
2. [Traktor Overview / Multi-Track Waveform](https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/traktor-overview.html): всеки от четирите stems има Volume/Mute, Filter ON + filter amount/type и FX Send ON + send amount. Traktor използва Stem Deck; VECTOR използва **отделен** независим 4-stem stage.
3. [Basic Usage Tutorials / Waveform and Stripe](https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/basic-usage-tutorials.html): Ultraviolet, Infrared, X-Ray, Spectrum; waveform zoom +/- и reset; цялостен stripe view.
4. [Preferences / Track Decks](https://docs.native-instruments.com/ni-tech-manuals/traktor-pro-manual/en/preferences): 0–120 секунди конфигурируем Track End Warning, маркиращ края на песента; ограничения и други Transport настройки.

### Реално добавени модули

| Сверена функция | ORBIT интеграция и тест | Ограничение |
| --- | --- | --- |
| Четири stem Filter amount + ON/OFF | Реален за всеки stem Web Audio BiquadFilter с true dry bypass, low-pass при отрицателна и high-pass при положителна стойност, ±1 нормализиран диапазон | Няма идентичен NI filter response; standalone stage, не Stem Deck flavor |
| Четири stem FX Send amount + ON/OFF | Реален post-fader send след level/mute/solo, общ ограничен feedback delay return към master/recording; FX OFF = zero send | Не е NI FX Unit 1–4 assignment/sends; изходът не е независимо routable чрез Deck A–D |
| Увеличаване и намаляване на waveform | Истинско canvas crop от заредената песен, zoom 1×/2×/4×/8×; позицията за seek се преизчислява точно спрямо видимия прозорец | Не променя аудио обработката или основния detail-wave renderer; zoom е за ORBIT overview |
| Ултравиолетов/Инфрачервен/X-Ray/Spectrum облик | Четири палитри в ORBIT Pro. Визуалните цветови преобразувания се прилагат на живо върху съществуващите waveform canvas; настройката е локална | **Не** е реална многолентова спектрална честотна карта, нито NI waveform rendering |
| Track End Warning | 0/15/30/60/90/120 s; червен END статус при пуснат deck с действителна оставаща продължителност; без мрежови заявки | Няма автоматичен микс или автоматичен fade, само визуално предупреждение |
| Offline/web safe | Същите файлове и сигурен allowlist 100; Service Worker cache v23; без кеширане на локалното аудио | Браузърната версия не е native/ASIO |
| Реални regression gates | Stem audio graph routing, invalid input guards, waveform zoom/click mapping, Chromium UI controls, PWA and public HTTPS smoke | Това са source/CI и browser тестове, не физически DVS/контролер QA |

### Важни оставащи съществени ограничения

**Непотвърдени или отсъстващи от browser parity:** напълно интегрирани Stem Deck flavors с темпо/cue/loop връзка към всеки дек; лицензираният RX separator и NI stem quality; DVS timecode, CDJ HID и factory mappings; ASIO/multichannel external mixer; Link и MIDI Clock peer sync; лицензираните 17 Pattern Player kits; реална Beatport subscription авторизация/streaming; оригинален NI Ozone DSP; точни NI FX algorithms/пресети; независим hardware/long-run QA. Пълна 100% идентичност **не е потвърдена**.

**Release правило:** сливане в main само след успешни unit/integration (Windows + Ubuntu), Chromium browser acceptance, PWA/static builder, production deployment и анонимен HTTPS smoke test на точно **https://orbit-dj-studio.vercel.app/studio/**. Не се променят DNS записи или настройките за други проекти.
