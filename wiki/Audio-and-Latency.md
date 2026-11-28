# Аудио архитектура, Master/Cue и latency budget

## Текуща реализация

Браузърните издания използват **Web Audio API** (AudioContext, AudioBufferSource, DSP, AudioWorklet), стерео Master и Cue/PFL маршрути. VECTOR има UI бутон **Check audio engine**, който показва отчетените от браузъра `sampleRate`, `baseLatency` и `outputLatency`.

Тези стойности **не са** физически измерена round-trip латентност, ASIO buffer размер, drift между устройства или сертификат за липса на dropout.

## Нативна основа

`apps/vector-dj/native/` реализира тестов C++20 SPSC стерео ring buffer с fixed capacity и deterministic offline backend. Кодът е полезен за изследване на callback безопасност и бъдеща WASAPI/ASIO интеграция, но **не е свързан с основния DJ runtime** и **не съдържа завършен WASAPI/ASIO backend**.

## Предложени инженерни прагове

| Показател | Цел за бъдещо приемане, не текущо измерване |
| --- | --- |
| Честота | 48 kHz |
| Buffer | 256 frames, около 5.33 ms на буфер |
| Round-trip p95 | До 12 ms, ако конкретната хардуерна конфигурация позволява |
| Xruns/dropouts | 0 потвърдени при реален 60-минутен тест |
| Master/Cue drift p95 | До 1 ms при общ clock или реална компенсация |

Използвай физически loopback, външен запис и журнали на драйвера. `MediaRecorder` файл, който се декодира успешно, **не доказва** липса на кратки прекъсвания на аналоговия изход.

## Форматни приемателни тестове

```powershell
cd apps/vector-dj
npm.cmd run qa:native
npm.cmd run qa:fourdeck -- --wav "D:\Music\a.wav" --mp3 "D:\Music\b.mp3" --flac "D:\Music\c.flac" --aiff "D:\Music\d.aiff" --seconds 3600 --out "D:\QA\vector"
```

Последната команда е test runner, **не потвърдено проведен 60-минутен сет**. Изисква Electron, FFmpeg/FFprobe и лицензно използвани локални файлове. Виж [QA](Testing-and-QA.md).

## Manual stems и 60-минутен WebM запис

**Manual stem stage** зарежда четири вече разделени файла (vocals/drums/bass/other), стартира ги на един AudioContext часовник и предлага mute/solo/level. Те влизат в master шина и в съществуващия запис. Това **не** е ML separation; няма измерен SDR или лицензиран AI inference.

**60 MIN → FILE** записва MediaRecorder chunks **директно** на предварително избран WebM файл чрез `showSaveFilePicker()` и максимум 32 MiB чакащи за запис данни. Това работи само в съвместими desktop браузъри и изисква реално 60-минутно приемане. Обикновеният Record mix продължава да използва 20-минутен memory fallback. Успешен WebM файл не доказва липса на физически dropout или измерена WASAPI/ASIO латентност.

## Software soak за 60 минути

Командата `npm.cmd run qa:soak -- --seconds 3600 --out D:\\QA\\vector-hour` генерира синтетични WAV/MP3/FLAC/AIFF, върти ги в реалния Electron AudioEngine за **3600 секунди**, записва master и отчита AudioWorklet callback continuity, FFprobe decode, chunks и timestamps. За слушане/производствено приемане е необходим реален PC и при нужда физически loopback. **Тестът не е изпълнен на реален 60-минутен сет от тази среда.** [Пълни стъпки](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/AI_STEMS_SYNC_SOAK_BG.md).
