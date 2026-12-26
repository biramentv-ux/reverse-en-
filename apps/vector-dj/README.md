> **Актуализация на пълния каталог (2026-11-29):** [Продуктовата таблица на Native Instruments](https://www.native-instruments.com/products/traktor-pro/) изрично показва **43 Available Effects + 9 Mixer/Channel Effects**. [Онлайн Effect Reference](https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/effect-reference.html) описва подробно само **31 Deck FX**. VECTOR вече има **43 selectable Deck FX + 9 Mixer FX**, но **12-те допълнителни** са реконструирани чрез [NI статия за Filter:92](https://www.native-instruments.com/blogs/blog/how-to-use-mix-effects-with-traktor) и [исторически списък от Traktor MIDI mapping community](https://maps.djtechtools.com/mappings/8878), както и [Macro FX описания от DJ TechTools](https://techtools.zendesk.com/hc/en-us/articles/202165534-NEW-MACRO-FX). Те са **кандидати за съответствие, не е потвърдена еднаквост с FX selector на актуалния Traktor Pro 4**. Това са самостоятелни VECTOR DSP approximations, не NI sound-identical реализации.

# VECTOR DJ — стартов билд 0.1

Самостоятелно локално DJ приложение с функционален ориентир Rekordbox. Собствена реализация, развита от локално копие на ORBIT 0.7; не е продукт на Pioneer DJ/AlphaTheta и не е пълен заместител на Rekordbox.

## Стартиране

Отвори `start.cmd`, или изпълни `node server.mjs` и отвори http://127.0.0.1:4318. Нужен е Node.js 20+. Приложението използва отделен порт и отделно браузърно хранилище от ORBIT.

Четири дека A/B/C/D, EQ, филтър, кросфейдър, cue точки, loops, еднократен sync, key lock, echo/room, sampler, MIDI Learn и запис са включени от съществуващия собствен двигател. Използвай бутоните A/B/C/D в библиотеката за зареждане на оригиналните demo loops. Клавиши 1–4: play/pause; Space: спиране; Z/X/C/V: sampler.

## Rekordbox XML

Ръчни loops: след зареждане на песен използвай IN за начало и OUT за край (минимум 10 ms). OUT връща в IN и запазва play/pause състоянието. Q подравнява към beatgrid при наличен BPM. OFF изключва loop; RELOOP връща последния ръчен, beat или извикан Memory loop за текущата песен. SAVE MEMORY го запазва за следващо зареждане. Новата песен изчиства недовършената IN точка и региона за RELOOP.

1. В Library Exchange избери собствен XML export или Paste XML → Preview XML.
2. Прегледай броя песни/плейлисти и предупрежденията. Import collection & playlists добавя данните. Съществуващите песни се запазват; плейлистите се добавят като нови crates с уникални имена.
3. Избери песен в Audio to link и посочи точния аудио файл. Няма автоматично четене от XML пътищата. Декодираната дължина трябва да е до 2 секунди от XML стойността. Изборът на правилната песен остава твой; равната продължителност не доказва идентичност.
4. Зареди свързаната песен в дек. Cue точки 0–7 и единичен 4/4 grid anchor се прилагат. Memory cues, loop marks и динамичен grid се съхраняват като метаданни, но не се изпълняват.

Лимити: XML 10 MB / 5000 песни / 100 плейлиста; аудио 256 MiB на файл, без фиксиран общ лимит за библиотеката. Големите декодирани файлове и няколко едновременно заредени дека изискват значителна оперативна памет. Повторенията на песни в XML плейлисти се запазват в реда им. В crate order бутоните + и × повтарят или премахват отделен ред; груповото премахване по избрана песен засяга всички нейни повторения. Импортът на песни е една IndexedDB транзакция; crates се записват отделно и при проблем съобщението посочва кое е запазено. При недостъпно хранилище XML импортът отказва без запис. Библиотеката е локална за браузъра и адреса; изчистването на browser data я премахва.

## Проверки и пакетиране

```powershell
npm.cmd ci --ignore-scripts
npm.cmd test
npm.cmd run build
```

Build създава нова папка в `dist/`, с SHA-256 manifest и файловете за стартиране. Това е portable web/Node пакет, не самостоятелен Windows EXE. Runtime не изисква npm install. Запази LICENSE/NOTICE под public/vendor за включения SoundTouchJS процесор.

Аудио проверките са на `/qa.html`, MIDI — `/midi-qa.html`. Историческите browser проверки на ORBIT не са доказателство за този fork. Текущите ограничения и приемателни критерии са в [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md).

## Windows EXE (2026-11-05)

Изпълни npm.cmd run pack:win за самостоятелен Windows x64 пакет с включен Electron runtime. Пакетирането изпълнява тестовете преди създаване на нова папка dist/windows-*. Стартиране: VECTOR DJ Studio.exe в създадената папка. Запази цялата папка. Не е нужен отделен Node.js. Пакетът не е подписан и не е инсталатор.

Desktop използва порт 4319 и отделно хранилище VECTOR DJ Studio. Browser версията на 4318 има отделна библиотека; няма автоматична миграция. Точният последен път и SHA-256 списък са в output/latest-windows-build.json.

XML export: Export XML изнася песни с file location и плейлистите им. Песни без location се пропускат с отчет. Аудиото не е включено. Импортът в истински rekordbox още изисква проверка.



## Session recovery and audio engine diagnostic controls (2026-11-28)

After the first successful track load, a four-deck crash-recovery snapshot is saved periodically. On restart, click **RESTORE SET** to load recoverable positions, tempo, loop, mixer, PFL and key-lock states from local metadata. It never auto-plays audio or persists music files to localStorage. See [session recovery and limitations](docs/SESSION_RECOVERY.md).

In the Audio dialog, **Check audio engine** reports sample rate and browser/Electron-provided base/output latency. These are *reported* values, not a physical round-trip measurement. No native ASIO implementation or real-hardware latency certificate is implied. This release remains an experimental DJ project with explicit remaining acceptance tasks.

## Нови приемателни проверки (2026-11-29)

В `apps/vector-dj/docs/PRO_ACCEPTANCE_GATES_BG.md` са определени седемте професионални критерия и ясна разлика между реализиран код, тестови инструменти и реално проверена хардуерна функционалност.

- `npm run qa:fourdeck -- --wav "D:\\Music\\a.wav" --mp3 "D:\\Music\\b.mp3" --flac "D:\\Music\\c.flac" --aiff "D:\\Music\\d.aiff" --seconds 3600 --out "D:\\QA\\fourdeck"` — real-time Electron тест на четирите дека и запис. Изисква Electron, ffmpeg/ffprobe и четири собствено предоставени файла. **Не е изпълнен в настоящата разработваща сесия.**
- `npm run qa:media -- --wav FILE --mp3 FILE --flac FILE --aiff FILE --recording FILE --seconds 3600` — отделно проверява входните кодеци и завършен запис, но не може само по себе си да докаже произхода на микса или липсата на физически dropout.
- `npm run qa:windows-integrity -- --package DIR --manifest FILE` — валидира SHA-256 за всеки файл от Windows portable пакета; не проверява цифров подпис.
- `npm run qa:native` — CMake / C++20 компилация и CTest на offline audio backend и SPSC stereo ring; това не е ASIO или WASAPI.

Документация за нативния модул: `native/README.md`. Пълният хардуерен и Windows 11 acceptance остава отворен.

## Уеб разширения от 2026-11-29

- **SYNC ALL:** общо sample-clock подравняване на заредените дека; продължителен tempo follow само за поддържани сценарии.
- **Complete library backup:** преносим `.vectorbackup` с оригиналното аудио, метаданни и SHA-256 проверки; restore само в празен профил.
- **Manual stem stage:** реално смесване на четири предварително разделени файла, без ML source separation.
- **60 MIN → FILE:** bounded MediaRecorder запис директно в WebM файл чрез File System Access API; останалите браузъри са ограничени до предишния in-memory 20-minute режим.
- **Run device self-test:** реален browser IndexedDB и OfflineAudioContext smoke test, локален JSON отчет. Това не замества физическо iPhone/Android приемане.

Виж [техническия отчет](../../docs/WEB_IMPLEMENTATION_2026-11-29_BG.md).

## Traktor Pro 4 FX-reference rack

Добавен е оригинален за VECTOR браузърен FX Rack, който има съпоставителен каталог от **31 Deck FX / 9 Mixer FX**, Single/Group режим, 3 последователни слота, Wet/Dry, 3 Single параметъра, ON, Reset и MIDI mapping. Буферните ефекти (Beatmasher, Reverse Grain, BeatSlicer, Turntable FX, Bouncer, Transpose Stretch, Auto Bouncer и Digital LoFi sample hold) са реализирани чрез AudioWorklet. Имената са взети от официалната документация, **но звукът е приблизителен, не идентичен с NI DSP**. Допълнителни Freeze/switches/специфични оригинални пресети и 4 глобални FX units с routing все още не са налице.

[FX матрица и NI документация](../../docs/TRAKTOR_PRO_4_FX_MATRIX_BG.md) · [Wiki — Traktor Pro 4 FX](../../wiki/Traktor-Pro-4-FX.md) · [Chromium 15/15 PASS](https://github.com/biramentv-ux/reverse-en-/actions/runs/46205191112).

## Глобални FX Units 1–4

Вграден FX router с четири единици, A/B/C/D assignments, Insert pre-fader, Post-Fader и **Internal AUX Send (приближение, не хардуерен Traktor External Send)**. На разположение са Single/Group, три серийни FX слота, MIDI targets, JSON preset export/import и binary backup на настройките. За да го използваш, отвори **FOUR CHANNELS → GLOBAL FX UNITS 1–4**. По подразбиране единиците са неприсвоени, докато не поставиш отметка за дек. [Пълно ръководство](../../docs/FOUR_GLOBAL_FX_UNITS_BG.md). [Chromium acceptance 17/17](https://github.com/biramentv-ux/reverse-en-/actions/runs/46206580684).

## Измерване на FX звук срещу референтен Traktor WAV

Команда: `npm.cmd run qa:fx-reference -- --reference "D:\\FX-QA\\Traktor.wav" --vector "D:\\FX-QA\\VECTOR.wav" --report-only`. Резултат: RMS error, max absolute error, correlation, alignment и exact sample match. Сравняването изисква собствени разрешени записи от Traktor Pro 4; **не обещава bit-identical звук без измерване**. [Ръководство](../../docs/FX_AUDIO_REFERENCE_QA_BG.md).


## Serato DJ Pro-oriented integration (2026-11-29)

VECTOR DJ now has two **independently written**, browser-native workflows inspired by the official Serato DJ Pro manual. VECTOR is not Serato DJ Pro and this is not licensed Serato integration.

**Scratch Banks:** Open **SCRATCH BANKS · SERATO-INSPIRED PERFORMANCE** above the library. Choose BANK 1–4 and PAD 1–8, assign a locally imported track, optionally choose its saved Hot Cue, Key Lock and Repeat. Click a pad in the Deck A or Deck B column to load the track. A **playing deck cannot be overwritten**; pause it first. Shift-click a pad or click RESTORE PREVIOUS to load the prior track and position. The assignments are local track references, not Serato scratch-bank files.

**Cue Edits (Flip-inspired):** Each deck has a **VECTOR CUE EDITS** panel under Flux. Load and play a track, ARM, press a saved Hot Cue or Hot Loop one or more times, then STOP EDIT, set NAME/LOOP and SAVE. START replays the cue edit automatically from its recorded audio-clock actions. LOOP SNAP rounds the captured sequence length to the next beat, not a proprietary variable-beatgrid implementation. Up to six local Cue Edits per track; only original VECTOR metadata is stored. There is **no recording of Censor actions, no Serato Flip file compatibility, and no sample-accurate guarantee for browser-frame scheduling**.

Both data sets are included in the full local binary library backup. PWA shell v19 caches the new modules for offline use. Serato DVS, hardware activation, licensed FX, Pitch 'n Time and streaming integrations are **not** implemented.

[Serato DJ Pro 5.1.0 comparison, official references, test matrix and known gaps](docs/SERATO_DJ_PRO_PARITY_BG_20261129.md).


## Serato documentation parity, phase 2 (2026-11-29)

[Detailed Bulgarian DVS/M3U/FX/hardware report](docs/SERATO_DVS_M3U_FX_INTEGRATION_BG_20261129.md)

**DVS Input Lab:** Audio settings → DVS INPUT LAB. Explicit permission and stereo capture through AudioWorklet; measures generic 1 kHz quadrature input quality, direction and relative speed. Optional REL only follows forward tempo on an actively playing deck after manual ARM. Audio from the control input is silenced and never sent to master/PFL. Does **not decode Serato Noisemap**, ABS positions, or reverse scratches. Does **not claim hardware certification**.

**Serato History M3U:** Import local .m3u or .m3u8 as a VECTOR crate after showing a match preview. Matching requires an unambiguous existing local track, by filename or exact Artist/Title. Original paths are never opened, remote URLs rejected, no audio imported or changed. Serato's private .crate/.subcrate/databaseV2 formats are **not** supported.

**FX reference and standard MIDI:** Public Serato effect names are mapped to 13 independent existing VECTOR WebAudio DSP approximations with working enable/bypass, not Serato licensed algorithms or plug-ins. Web MIDI Learn now exposes Scratch Banks pads and Cue Edit controls. No official Serato license unlock, Pitch 'n Time DJ, ASIO or plug-and-play mapping is provided.

**Offline app:** cache shell v21; all new static modules are included, not imported music or input streams. Physical DVS devices, real audio-interface latency, digital vinyl control reliability and officially supported controllers remain unverified.


### PR #16 follow-up for desktop permission & asynchronous imports

The Electron desktop static server now allows same-origin microphone only, still denying camera/geolocation. Electron explicitly asks the operator whether to allow AUDIO-only input; screen/video capture remains denied. This is a code-path integration, **not** device-verified DVS support. Stale asynchronous M3U preview imports, filename hashes and conflicts with scheduled tempo automation are prevented. PWA cache **v21** updates existing browsers.

## AI STEMS на дека (един бутон)

`AI STEMS` разделя заредения в дека трак с HTDemucs в браузъра и зарежда vocals, drums, bass и other директно в дека.

- Първото натискане сваля модела `htdemucs_fp16weights.onnx` (166 MB) от [StemSplitio/htdemucs-onnx](https://huggingface.co/StemSplitio/htdemucs-onnx), проверява SHA-256 и го пази в браузъра. Лицензът MIT е деклариран в model card-а от качилия го.
- Разделянето върви в Web Worker: WebGPU, ако го има, иначе WASM (значително по-бавно).
- Готовите stem-ове се кешират в браузъра по съдържанието на звука (до 10 трака, 16-bit), така че повторно натискане ги зарежда без ново смятане.
- Тракове до 8 минути; едно разделяне едновременно; нужна е много памет.
- Ако декът свири, когато stem-овете са готови, спри го и натисни `LOAD AI STEMS`.
- Не работи в desktop обвивката: нейният CSP блокира runtime-а и свалянето.

## Импорт на Traktor collection.nml

В Library Exchange избери `collection.nml`. Влизат заглавия, изпълнители, BPM, първият grid anchor, hot cue 1–8, hot loops и плейлистите. Аудиото се свързва ръчно, както при Rekordbox XML. `Export Traktor NML` прави `collection.nml` със същите полета за траковете, които имат файлов път. Импортирай го от Traktor, не презаписвай своя файл. Не се импортират тонални ключове, cue без hot cue слот и допълнителни grid markers. Лимити: 50 MB, 5000 песни, 100 плейлиста.

## FLUX режим

С `FLUX ON` песента пази виртуална позиция: след изход от loop декът прескача там, където щеше да е, а hot cue pad-овете (без hot loop) действат докато ги държиш. Beat jump не се връща.

## Loop roll, loop move, gain и key shift

- **ROLL ⅛–1:** loop докато държиш бутона, после декът продължава от мястото, където щеше да е.
- **◀ LOOP / LOOP ▶:** мести активния loop с една негова дължина.
- **GAIN / AUTO GAIN:** ±12 dB; AUTO изравнява трака към около -14 dBFS RMS при зареждане, без да минава пиковете над 0 dBFS.
- **KEY SHIFT:** ±6 полутона, само при включен KEY (key lock).

## Микрофон

`MIC ON` в миксера пуска микрофона към master-а, така че влиза и в записа. Ползвай слушалки, за да няма микрофония. Няма talkover (автоматично приглушаване на деките).

## Talkover, loop recorder, load cue и тонални ключове

- **TALKOVER:** при включен микрофон деките се свалят с около 12 dB, докато говориш.
- **LOOP REC:** записва 1, 2 или 4 такта от master-а от следващия такт на SYNC LEADER в избрания sample pad. Записаните pad-ове се пазят в браузъра и след reload (не влизат в .vectorbackup).
- **SET LOAD CUE:** тракът стартира от тази точка при всяко зареждане. Пренася се в NML (cue тип load).
- **NML тонални ключове:** импорт и експорт на `MUSICAL_KEY`. Fade-in и fade-out маркерите също се пренасят.

## Темпо диапазон и Cruise mode

- **±8 / ±16 / ±50%:** изборът е до tempo плъзгача. ±50% работи само без KEY; BEAT SYNC остава в ±16%.
- **CRUISE:** пуска библиотеката по ред на дек A и B с 8-секунден crossfade. Почита SET FADE IN / FADE OUT и подравнява beat-овете при преход, когато разликата в темпото е до ±16%. Пауза на свирещия дек задържа Cruise.

## Slicer, keyboard mode и release FX

- **SLICER 1–8:** държиш, за да въртиш един beat от текущата двутактова фраза; пускаш и песента продължава в тайминг.
- **KEYBOARD CUE:** свири избрания hot cue на ±5 полутона. Изисква включен KEY.
- **VINYL BRAKE / ECHO OUT / BACKSPIN:** спират дека с ефект.

## My Tag, цветове, active loop и phrases

- **COLOR / MY TAGS:** на заредения трак; търсачката в библиотеката намира и по тях.
- **SAVE ACTIVE LOOP:** записва текущия loop; при следващо свирене декът влиза в него сам, когато стигне до началото му.
- **PHRASE:** цветна лента под waveform-а (intro, verse, build, drop, break, outro). Приблизителна оценка по силата на звука на всеки 8 такта, не истински музикален анализ.
