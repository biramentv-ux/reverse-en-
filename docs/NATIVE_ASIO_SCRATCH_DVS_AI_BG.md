# VECTOR DJ native ASIO / Scratch / DVS / AI gate · Български · 29.11.2026

## Реално доставено

- Windows Native WASAPI WAV A-D декове: 48k stereo PCM16/Float32; отделен desktop транспорт, не общ AudioEngine.
- Нов non-RT disk-backed forward/reverse varispeed scratch, скорост -4.0..4.0 (в desktop UI -2..2). Аудиото се чете от файл в worker, не от render callback. За смяна на режим се използва атомарно потвърден FIFO flush. Има синтетичен C++ unit test за реални обратни семпли и линейна интерполация.
- Нови безопасно валидирани SCRATCH A -1.0 / SCRATCH A 0 / SCRATCH A OFF команди през съществуващия Electron -> C++ pipe. Generic Web MIDI Learn може да управлява native slider и OFF от избрано MIDI input.
- DVS INPUT LAB (Web AudioWorklet) вече има допълнителен операторски ARM режим само в Electron: независим двуканален 1 kHz квадратичен сигнал дава signed REL speed на native WAV scratch. Stop, загуба на валиден сигнал, 750 ms timeout, сменен mode или скрит прозорец освобождават scratch.
- Предишният ONNX WebGPU/WASM user-supplied HTDemucs-compatible inference сега изисква и отделен файл с декларация за лиценз на weights + правилен SHA-256 на конкретния model файл. Декларацията доказва само идентичност на файл и заявени права, а не външна лицензионна проверка. Pinned ONNX runtime е от CDN, така че първо стартиране НЕ е гарантирано офлайн.
- Отделен Windows ASIO native probe, използващ реални ASIOCreateBuffers / ASIOStart / ASIOStop callbacks и малък stereo test-tone. По подразбиране CMake опцията е OFF, SDK не е включен, а binary не се поставя в публичните инсталатори.

## ASIO локална компилация, САМО при законно придобит SDK

Операторът трябва да има лицензирания SDK на Steinberg и инсталиран ASIO driver. Нищо от SDK не е vendored или подложено на автоматичен download. Пример:

    cmake -S apps/vector-dj/native -B native-asio -DVECTOR_ENABLE_EXTERNAL_ASIO=ON -DVECTOR_ASIO_LICENSE_ACK=ON -DVECTOR_ASIO_SDK_ROOT="C:\SDK\ASIO"
    cmake --build native-asio --config Release --target vector_asio_probe
    .\native-asio\Release\vector_asio_probe.exe --list
    .\native-asio\Release\vector_asio_probe.exe --driver="EXACT DRIVER NAME" --seconds=10

Това е физически output diagnostics за точно 48k, 2 канала, float32/int16 little-endian. Не е производствен engine/backend, не е интегриран към C++ DJ миксера, не е валидирано с физически драйвер. Лицензната отметка в CMake не предоставя права за разпространение на SDK или binary. Официален източник: https://www.steinberg.net/developers/

## Generic DVS REL · как се пробва

1. В Windows desktop се избира 1-4 локални WAV през File -> Native WAV.
2. В DVS INPUT LAB натиснете START MONITOR, разрешете достъп само до stereo line-in и подайте свой независим квадратурен control tone (около 1 kHz).
3. Потвърдете валиден сигнал без клипинг, изберете конкретния native deck, MODE = NATIVE REL (BETA), натиснете ARM.
4. Подписаната скорост на сигнала контролира реалното WAV scrub. DISARM / STOP INPUT / pagehide / invalid stream освобождава scratch.
5. Това НЕ е licensed Serato/Traktor/Rekordbox timecode decoder, ABS позиция, Serato Noisemap, сертифициран DVS винил или turntable motor tracking.

## AI: входна декларация

Моделът изисква JSON, schema vector-model-attestation-v1, полета model, sha256 (64 hex), weightsLicense, licenseEvidence (официален https link), localUseAuthorized=true и redistributionAuthorized (boolean). Примерен формат в docs/NATIVE_TRANSPORT_MIDI_AI_XML_BG.md. AI интерфейсът отказва изпълнение преди да съвпадне SHA-256. Работи с реален ONNX Runtime (WebGPU/WASM), но конкретен лицензиран model/VRAM/audio quality не е предоставен и не е проверен физически. Има независим offline QA за stem waveform reconstruction и SI-SDR, само при предоставени WAV и ground truth.

## Хардуер / Подписване / Full Release Gates

- Конкретни USB MIDI/HID профили и физически VID/PID, firmware, jog touch, LEDs, hotplug и 14-bit rollover са НЕПОТВЪРДЕНИ. Generic Web MIDI Learn работи само след изрично разрешен input. Няма сертифициран vendor profile.
- Винилов scratch е реална обратна аудиоизвадка, но не е pitch-preserving scratch/phase lock, ABS DVS, автоматичен beatgrid sync или гарантиран xrun-free моторен модел.
- Външен ADC -> DAC loopback p50/p95/p99, 60+ минути dropout soak на реално ASIO устройство и четиридеков native FX/keylock остава за hardware QA.
- Скриптът scripts/sign-windows-release.ps1 проверява сертификат, подпис, RFC3161 timestamp и SHA-256. Няма предоставен trusted Code Signing сертификат/private key. GitHub CI инсталаторът остава UNSIGNED и не може да бъде наречен подписан. Няма промяна на DNS или публично production публикуване.

100% функционално и хардуерно покритие все още не е доказано.
