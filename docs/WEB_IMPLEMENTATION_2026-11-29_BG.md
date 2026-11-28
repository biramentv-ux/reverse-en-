> **По-нов статус:** От 2026-11-29 има [ONNX 4-stem AI интерфейс, AUTO SYNC и аудио-clock soak QA](docs/AI_STEMS_SYNC_SOAK_BG.md). Старите ограничения по-долу отразяват по-ранна итерация; AI weights, 60-min реално пускане и физическо приемане не са доказани.

# VECTOR DJ — уеб функционалност, итерация 2026-11-29

Това е отчет за **действително добавен код** и за **неизпълнените приемателни тестове**. Проектът е уеб приложение с GitHub Pages/PWA. Нативните ASIO/WASAPI драйвери не се изпълняват в браузър. Не се декларира 100% функционалност.

## 1. Пълна локална библиотека: архив / възстановяване

Файлове: `public/full-backup.js`, `public/full-backup-ui.js`, `tests/full-backup.test.mjs`.

В интерфейса секцията **Complete library backup** позволява:
- **Export complete backup**: бинарен `.vectorbackup` архив (формат `VDJAR01`), включващ **запазените** записи в IndexedDB `tracks` и свързаното реално аудио, cue точки, beatgrid, crate данни, MIDI mappings, sampler settings и валидни snapshots на сесията.
- **Restore on an empty profile**: проверява формата, броя записи, границите на размера и **SHA-256 на всеки аудио блок от 1 MiB**, преди да пише в IndexedDB. Не презаписва съществуващи песни или локални настройки. Изисква празен браузърен профил и спрени/разтоварени декове.
- Чете/хешира аудиото на части. Макс. файл: **256 MiB**, макс. всички аудиофайлове: **8 GiB**, макс. метаданни: **16 MiB**. При големи архиви изискванията на браузъра за Blob/изтегляния и дисково пространство остават приложими.
- При грешка в операцията rollback-ва настройките и IDB транзакцията. **Не е доказана crash-atomic transaction между IndexedDB и localStorage**. Не използвай архива като единствено копие.

**Не се архивират** самостоятелно изтеглени WAV/WebM записи, които вече са извън библиотеката, настройки на драйвери и физически устройства, както и временни несъхранени редакции.

## 2. Четиридеков SYNC ALL

Файлове: `public/sync-schedule.js`, `public/engine.js`, `public/mixer-layout.js`, `tests/sync-batch.test.mjs`.

**SYNC ALL** изчислява позициите и скоростите на всички заредени follower декове *преди* промяна на транспорта. До 3 followers се подравняват спрямо избран playing leader на **един общ бъдещ AudioContext sample-clock timestamp**. Съществуващият `FOLLOW` може да бъде включен автоматично само при съвместими маркери/темпа. При loop/keylock/неподдържан grid има **еднократно подравняване**, а не обещан постоянен phase lock. Seek и промяна на транспорт все още прекъсват follow и може да изискват повторно SYNC ALL.

Тестовете обхващат планиране и fail-closed отхвърляне на несъвместими followers. **Няма доказан p99 beat deviation ≤2 ms в реална четиридекова сесия с динамични темпа, keylock и loops.**

## 3. Четири ръчни stems

Файлове: `public/stem-stage.js`, `public/stem-stage-ui.js`, `tests/stem-stage.test.mjs`.

**Manual stem stage** приема четири **вече разделени** аудиофайла: vocals, drums, bass, other. Декодира ги локално, проверява близки sample lengths, синхронно пуска 4 AudioBufferSource на едно време в AudioContext и предлага отделни gain/mute/solo контроли. Изходът се смесва в **master/recorder шината** на VECTOR.

Това е реален **stem playback/mixer**, а **не** AI source separation. Не са интегрирани ML weights/inference, няма SDR/SIR/SAR quality benchmark, няма измерен GPU/VRAM разход. Stem stage е отделен master bus, не 4-deck pitch/crossfade stem layer.

## 4. 60-минутен master запис

Файлове: `public/record-to-file.js`, `tests/record-to-file.test.mjs`, актуализиран `public/app.js`.

**60 MIN → FILE** изисква secure-context браузър с `showSaveFilePicker()` и File System Access API (например Chrome/Edge desktop). Потребителят избира изходен WebM файл **преди** началото; всеки MediaRecorder chunk се пише **последователно** с максимум **32 MiB** отложени парчета. При диск/квота/скоростен проблем записът се прекъсва с изрична грешка. Нормалният **Record mix** остава с 20-минутен лимит и паметно събиране, за браузъри без този API.

**Потвърдена е unit логиката за chunk order, backpressure, disk error и finalize, не реален 60-минутен сет с доказан analog output.** Пълен набор входове WAV/MP3/FLAC/AIFF и 60-min реално приемане: `npm run qa:fourdeck` в Electron и FFmpeg отчет. Физически dropouts, master/cue drift и round-trip latency не се измерват от MediaRecorder.

## 5. Мобилна приемателна диагностика

Файлове: `public/web-device-check.js`, `tests/web-device-check.test.mjs`.

**Run device self-test & save JSON** изпробва реален IndexedDB write/read в изолирана временна база, 100 ms OfflineAudioContext signal, локалния PWA cache и наличните Touch/MIDI/Recording APIs. Отчетът се **изтегля като JSON**. Няма телеметрия, качване на файлове, микрофонни разрешения или промяна на потребителската библиотека.

Тестовете в Node са със симулирани браузърни интерфейси; реално изпълнение на физически **Android Chrome** и **iPhone Safari (Add to Home Screen)** не е удостоверено. Не е проверен background playback под iOS, Bluetooth latency, Safari IndexedDB eviction, MIME/codecs или екранен четец.

## Приемателна матрица

| Цел | Код | Software tests | Реални устройства / дълъг аудио тест |
| --- | --- | --- | --- |
| Full backup/restore | Добавен | CI Node тестове | Browser storage + crash injection предстоят |
| 4-deck SYNC ALL | Добавен | Planner и mock audio-clock | Continuous sync/keylock/seek/loops не е доказан |
| Stem playback | Добавен | Mock 4-source Web Audio | Real-file playback предстои |
| AI stems separation | ONNX Runtime Web интеграция с локално подаден модел | Tensor DSP с mock model | Истински checkpoint, лиценз, SDR и GPU приемане предстоят |
| 60-min direct recording | Добавен (desktop API only) | Mock file writer | Реален 60-min запис + physical loopback предстои |
| iOS/Android device self-test | Добавен | API smoke unit tests | Физическите устройства предстоят |
| GitHub Pages live + HTTPS | Статичен клон е качен | Pages CI sync | Domain verification и TLS предстоят |

## Команди

От корена:
```powershell
cd apps/vector-dj
npm.cmd test
npm.cmd run test:coverage
```

След активиране на `https://dyrakarmy.eu/studio/`, отвори уеб приложението, използвай посочените бутони и изтегли локалните отчети. За независим 60-минутен Electron QA инструмент и четири лични файла:
```powershell
npm.cmd run qa:fourdeck -- --wav "D:\Music\a.wav" --mp3 "D:\Music\b.mp3" --flac "D:\Music\c.flac" --aiff "D:\Music\d.aiff" --seconds 3600 --out "D:\QA\fourdeck"
```

**Критерий за 100%:** успешни всички функционални сценарии и реално устройство/браузър приемане за предварително обявените и поддържани уеб API, а не просто достигане на 100% line coverage.
