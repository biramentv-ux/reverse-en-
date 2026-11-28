# VECTOR DJ — AI stems, адаптивен sync и 60-минутен аудиотест

Статус: **инженерна реализация с автоматични тестове, НЕ завършено физическо приемане**. Уеб приложението не предоставя native ASIO, hardware DVS или гаранция за нулеви реални xrun/dropout.

## 1. Реално AI разделяне на песен на четири stems

Модули: `apps/vector-dj/public/ai-stems-onnx.js`, `stem-stage-ui.js`, `stem-stage.js`, `stem-wav-export.js`.

1. Отвори **Manual stem stage → AI SEPARATION · ONNX / LOCAL**.
2. Избери **собствен** WAV/MP3/FLAC/AIFF файл, с продължителност **1–120 секунди** и размер до 96 MiB.
3. Избери локално `.onnx` файл на съвместим **4-stem HTDemucs**, до 400 MiB, за който имаш необходимите права. **Няма автоматично изтегляне или публикуване на моделни тежести.** Проверявай лиценза на всеки отделен checkpoint.
4. Натисни **Separate locally with AI**. Браузърът зарежда ONNX Runtime Web `1.22.0` от фиксиран JSDelivr адрес при нужда и опитва WebGPU, после WASM. **Музиката не се качва към сървър**.
5. Входът се преобразува до **44,1 kHz, stereo**. Моделът трябва да приема `[1,2,343980]` и да връща float32 `[1,4,2,343980]`, с ред на каналите **drums, bass, other, vocals**.
6. Аудиото се разделя на сегменти от 7,8 s с припокриване 25% и нормализиран overlap-add. След успешно отделяне четирите buffers се включват в съществуващия master/stem миксер.
7. **Download stem WAV** запазва всеки stem поотделно като 16-bit stereo PCM WAV, без качване. Няма гарантирано автоматично архивиране на AI output в IndexedDB.

**Източници за избор на модел и съвместим формат:** [demucs-onnx browser guide](https://stemsplit.github.io/demucs-onnx/browser/), [ONNX Runtime WebGPU](https://onnxruntime.ai/docs/tutorials/web/ep-webgpu.html). Фактът, че архитектурата Demucs е със свободен лиценз, **не е доказателство** за условията на конкретните преобучени weights. Не сме копирали чужди checkpoint файлове.

**Приемане, което още липсва:** изпълнение на действителен модел с публичен или разрешен тестов клип на истински Windows/Android/iOS браузър, качество SDR/SI-SDR на чисти тестови stems, GPU/VRAM/RAM пик, скорост, input/output sample accuracy, browser crash recovery. Текущите unit тестове използват фиктивен ONNX interface, за да проверят истинския DSP pipeline, но **не доказват качеството на невронния модел**.

## 2. AUTO SYNC: четири дека и реакция при промени

Файлове: `apps/vector-dj/public/adaptive-sync.js`, `sync-schedule.js`, `engine.js`, `mixer-layout.js`.

1. Зареди избраните аудиописти, задай правилни BPM/beatgrid markers, избери **SYNC LEADER** и стартирай лидера.
2. Натисни **SYNC ALL**, за да подравниш всички поддържани followers на един бъдещ AudioContext clock timestamp.
3. Натисни **AUTO SYNC ON** за адаптивно подравняване при нови маркери, seek, tempo rate, loop wrap и промени на избрания лидер.
4. Контролерът проверява приблизително на **250 ms**; ако изчисленият phase drift надвиши **20 ms** или относителната скорост на follower се отклони над 0,0015, планира корекция, ограничена с 1 s cooldown.
5. При някои валидни grid-и съществуващото `FOLLOW` поддържа предварително планирани темпо маркери. При keylock/loop/seek, когато постоянният follow не е възможен, **AUTO SYNC може да пренасрочи source** и да има чуваем преход.

**Това е автоматично фазово възстановяване, а НЕ доказан непрекъснат безшевен PLL.** Все още липсват p99 измервания под 2 ms при всички динамични темпа, seamless time stretching и гаранция за неслушаеми seek/loop преходи. Проверявай на понижено master ниво.

## 3. Едночасов реален софтуерен soak с четири кодека

Файлове: `apps/vector-dj/scripts/four-deck-soak.mjs`, `four-deck-live-qa.cjs`, `verify-mix-recording.mjs`, `public/four-deck-live-qa.js`, `public/qa-clock-worklet.js`.

**Нужно е** да работи Windows 11/друга desktop ОС с Node.js 20+, Electron, FFmpeg+FFprobe, наличен аудио изход и време за цял час. Инсталирай Electron **от корена** и VECTOR зависимостите **от неговата папка**:

```powershell
# от reverse-en-/
npm.cmd ci
cd apps/vector-dj
npm.cmd ci --ignore-scripts
npm.cmd run qa:soak -- --seconds 3600 --out "D:\QA\vector-one-hour"
```

**Не използвай `--ignore-scripts` за първоначалното инсталиране на Electron от корена**, защото може да попречи на изтеглянето на неговия изпълним файл.

`qa:soak` генерира четири **различни синтетични сигнала** с честоти 220, 330, 440 и 550 Hz, кодирани съответно в WAV, MP3, FLAC и AIFF, след което стартира реалния Electron `AudioEngine`, зарежда 4 дека, зацикля 30 s сигнала и **реално чака 3600 s**. Записва master във WebM/Opus и публикува:

- `four-deck-report.json` с време, брой записани chunks, source metadata, SHA-256 на вход и запис, sample rate, browser-reported latency и изрично незавършените hardware checks.
- `vector-fourdeck-recording.webm`, проверяван с FFprobe и FFmpeg.
- `soak-fixtures.json` с всички сигнали, кодеци и изходни пътища.
- `digitalCallbackContinuity` отчита броя AudioWorklet рендерирани кадри, прекъсванията в currentFrame и максималния неочакван frame jump. При установено прекъсване автоматичният **software PASS се отказва**.

За **кратък smoke test** без твърдение за едночасова надеждност:

```powershell
npm.cmd run qa:soak -- --seconds 15 --out "D:\QA\vector-smoke"
```

За истински собствени аудиофайлове вместо генерираните:

```powershell
npm.cmd run qa:fourdeck -- --wav "D:\Music\one.wav" --mp3 "D:\Music\two.mp3" --flac "D:\Music\three.flac" --aiff "D:\Music\four.aiff" --seconds 3600 --out "D:\QA\real-music"
```

**Важно:** Това е **software/audio-thread** тест. Дори да мине, той **не доказва**, че DAC/ASIO е без dropout и не измерва физически round-trip latency или drift на отделни master/cue устройства. За тези критерии е нужен *външен loopback recorder* с синхронизация към sample clock и отделен хардуерен лог. Измерването на `AudioContext.baseLatency` не е физическа латентност.

## Статус на приемане

| Функция | Код и unit tests | Real browser / model / audio hardware acceptance |
| --- | --- | --- |
| On-device HTDemucs 4-stem ONNX + export | Добавен, проверява tensor shapes, overlap-add, WAV | Не е изпълнен с истински licensed model и reference audio |
| Adaptive AUTO SYNC | Добавен, тестове на phase/rate/drift и cooldown | Не е gapless доказано при keylock/loop/seek |
| Един час real-time 4-codec Electron + digital callback monitor | CLI, AudioWorklet probe, structural checks и unit tests | **НЕ е стартиран** 3600 s на физически компютър |
| Physical master/cue xrun, round-trip и drift | Criteria дефинирани | Не е измерено |
| Android/iPhone long playback | PWA основа и device self-test | Не е изпълнено на реални устройства |

Официалното разпространение през `dyrakarmy.eu` зависи от отделното активиране на GitHub Pages, DNS, доказана собственост и TLS.

**Никакви измислени резултати:** Публикуван код, успешни Node тестове и готова команда за едночасово измерване не са равни на действително проведен едночасов тест.
