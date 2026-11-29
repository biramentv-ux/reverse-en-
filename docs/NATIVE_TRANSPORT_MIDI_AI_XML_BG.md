# ORBIT/VECTOR Native Transport, MIDI, ASIO, AI and XML acceptance
Дата: 29.11.2026 · PR #39

## Реално реализирано

- На Windows Electron, след изрично избиране на 1–4 WAV файла, C++20 feeder зарежда аудио през четири SPSC опашки и го миксира в event-driven WASAPI Shared.
- Sandboxed preload публикува само window.vectorNative.snapshot(), control() и subscribe(); валидирани IPC команди се приемат единствено от активния локален Electron прозорец. Уеб/PWA няма Node/FS или subprocess API.
- Появява се отделен Native WASAPI панел: Play/Pause A–D и native crossfader. Бounded ASCII протокол се чете от Windows anonymous pipe извън аудио callback. Render callback не чете файлове, не парсва команди, не прави heap allocations.
- Generic Web MIDI Learn има пет нови цели за native A/B/C/D play/pause и native crossfade. Трябва предварително изрично MIDI разрешение и реален съвместим вход. Това не са удостоверени vendor HID/LED профили.
- Валидни протоколни команди: PLAY A, PAUSE A, GAIN A 0..2, XFADE -1..1, MASTER 0..2, STOP. Не се приемат произволни shell, файл, мрежа или MIDI payloads.

ГРАНИЦА: Това е самостоятелен native WAV режим, не пълно заместване на съществуващите 4 Web Audio декове. Поддържа 48 kHz PCM16/float32 stereo, до четири WAV файла. Няма native seek/loop/scratch/DVS absolute position, keylock, real FX graph, USB controller profile, ASIO или физически xrun certification. Времетраенето на native session е ограничено. PLAY/PAUSE спира или възобновява FIFO consumption, не е frame-accurate timeline.

## AI weights: локален provenance gate

Съществува experimental user-supplied ONNX HTDemucs-compatible inference в Web Audio панела. Новият offline gate проверява SHA-256 на локален ONNX и операторско удостоверяване за конкретния лиценз на weights. Нищо не се изтегля, копира или публикува; това НЕ е правна или inference проверка.

Примерен документ rights.json (това само показва формат, НЕ предоставя права):

    {
      "schema": "vector-model-attestation-v1",
      "model": "Точно име и версия",
      "sha256": "64 hex symbols of the ONNX file hash",
      "weightsLicense": "Точните лицензионни условия за weights",
      "licenseEvidence": "https://official.example/rights",
      "localUseAuthorized": true,
      "redistributionAuthorized": false
    }

    cd apps/vector-dj
    node scripts/audit-local-onnx.mjs --model C:\AI\model.onnx --attestation C:\AI\rights.json --report C:\QA\model-report.json

FAIL при грешен SHA, неизвестен лиценз или липсващи доказателства. Това са self-declared rights; правата на Demucs кода не доказват сами по себе си правата на pretrained weights.

## Реални рекордбокс XML

Добавен е fail-closed private corpus auditor за папка с до 32 потребителски export XML файла (до 128 MiB всеки). Проверява semantic import/export/reimport, записва само SHA-256, counts, видове загуби и броя предупреждения, БЕЗ имена/пътища на музиката и без експортиране на оригиналния XML.

    cd apps/vector-dj
    node scripts/audit-real-xml-fixtures.mjs --folder C:\DJ\PrivateExports --report C:\QA\xml-report.json

FAIL при загуба на полета, неподдържани XML вложки или playlist folder flatten. Няма предоставени истински лични XML експорти за тази разработка. Успешен synthetic fixture тест НЕ е доказателство за 100% съвместимост с реален rekordbox 7. За приемане е нужен и реален import на получения XML в независим rekordbox.

Официален XML developer document: https://rekordbox.com/en/support/developer/?lang=en

## ASIO, DVS, HID

Steinberg ASIO SDK предлага GPLv3 open-source и proprietary licensing options. MIT кодът не бива да копира GPL SDK без съответна стратегия/преглед на лицензите. Тук НЯМА реален ASIO backend, Steinberg SDK или чужди proprietary timecode алгоритми.

Официална информация: https://www.steinberg.net/developers/

За реална поддръжка са нужни точните модели на Windows аудио интерфейс, ASIO driver version, MIDI/HID VID/PID, firmware, DVS analog inputs, audio clocks и най-малко 10 физически loopback измервания (p50/p95/p99), независима проверка на 60-минутен dropout soak, reconnect/hotplug и самостоятелно QA на jog/scratch/LED.

## Тестове/остатък

- C++ CTest: native transport parser + DSP + WAV streaming + WASAPI build/help.
- Node: безопасен child_process/stdin, origin gate, само Electron UI, native MIDI targets, XML/model provenance tools.
- Windows installer: native exe в resources, независим SHA-256 пакетен manifest и unsigned Inno Setup compile.
- НЕ са удостоверени физически ASIO, HID, DVS, измерена ADC→DAC latency, подписан installer, legal clearance на конкретен ONNX weights файл и XML import обратно в реален rekordbox.
- Няма DNS или production web промени.

Процентът остава непотвърден, без неоснователни „100%“ твърдения.
