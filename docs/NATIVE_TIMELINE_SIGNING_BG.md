# VECTOR DJ: Native Timeline & Signed Installer, stage 2

Дата: 29.11.2026.

## Транспорт

След избора от File > Play 1-4 native WAV decks, вътрешният C++ feeder поддържа:

- SEEK A 10000: скок до 10 секунди в локален WAV, с проверка на границите.
- LOOP A 1200 4800: възпроизвеждане на интервала 1.2–4.8 секунди.
- LOOP A OFF: премахване на loop.
- JOG A -50: относителен скок назад с 50 милисекунди.

Всички команди се валидират и се изпълняват на non-RT thread. За да не звучат стари семпли след SEEK, worker спира дека, иска FIFO reset от realtime render callback и изчаква атомарно потвърждение. Форматът на аудиоизточника остава 48 kHz PCM16/Float32 stereo WAV. Няма истински винилов scratch или DVS absolute position, time-stretch, keylock, beat-phase synchronization, ASIO или аудио гаранция за определени контролери.

## Правно ограничение за ASIO

ASIO SDK има GPLv3 и отделна proprietary licensing опция (https://www.steinberg.net/developers/). MIT приложението не може просто да копира GPLv3 SDK и да се представя за proprietary ASIO без лицензно решение. Реален ASIO callback и test с драйвер/хардуер предстоят; WASAPI Shared остава реалният Windows output.

## Подписване с Authenticode

Новият scripts/sign-windows-release.ps1 е fail-closed **локален операторски процес**. Изисква надежден code-signing сертификат в CurrentUser\My, с private key, Code Signing EKU, Windows SDK SignTool, timestamp сървър и проверима trust chain. Не съхранява сертификат или парола. Подписва отделно копие, не променя unsigned input и записва SHA-256 за двете.

Пример (замени сертификата с действителен 40-символен thumbprint):

    powershell -File apps/vector-dj/scripts/sign-windows-release.ps1 -Installer C:\Build\VECTOR-DJ-Studio-0.1.0-Setup-UNSIGNED.exe -CertificateThumbprint 0123456789ABCDEF0123456789ABCDEF01234567 -OutputDir C:\Releases\Signed

Без валиден подписващ сертификат не може добросъвестно да има **подписан** installer. CI продължава да произвежда unsigned проверен инсталатор; не твърдим подписване. Microsoft reference: https://learn.microsoft.com/en-us/windows/desktop/seccrypto/signtool


## Реален QA инструмент за локални AI Stems

Създаден е apps/vector-dj/scripts/qa-stems-quality.mjs. Работи **изцяло офлайн**, не изпълнява ONNX inference и не качва файлове. Потребителят трябва сам да предостави валидните 44.1 kHz stereo PCM16 или float32 WAV файлове, получени след отделно AI разделяне на оригинален микс. Оценява residual на реконструкцията (drums + bass + other + vocals срещу оригиналния микс) и по желание SI-SDR спрямо четири независими ground-truth стема. Без ground truth резултатът НЕ удостоверява качеството на разделянето.

Примерен JSON (локалните пътища са примерни, не са предоставени аудиофайлове):

    {
      "mix": "audio/mix.wav",
      "estimated": {
        "drums": "audio/out-drums.wav",
        "bass": "audio/out-bass.wav",
        "other": "audio/out-other.wav",
        "vocals": "audio/out-vocals.wav"
      },
      "reference": {
        "drums": "reference/drums.wav",
        "bass": "reference/bass.wav",
        "other": "reference/other.wav",
        "vocals": "reference/vocals.wav"
      },
      "minimumSiSdrDb": 5,
      "maximumResidualDb": -20
    }

Реално изпълнение:

    cd apps/vector-dj
    node scripts/qa-stems-quality.mjs --manifest C:\QA\stems-manifest.json --report C:\QA\stem-report.json

CLI отказва невалидни честоти, несъвпадащи дължини, nonfinite семпли, липсващи всички reference стемове за SI-SDR threshold и опит за презаписване на вход. Докладът съдържа само метрики/брой frames, не имена на песни или пътища. Флагът passed е смислен само спрямо избраните прагове; самостоятелно не доказва лицензни права или реална AI inference. Автоматичните тестове за тази функция ползват генерирано синтетично аудио.

## Оставащи физически/функционални тестове

ASIO driver callback + host licensing, конкретни USB MIDI/HID VID/PID и firmware профили, лицензирани DVS timecode, scratch с истинско обратимо аудио, ADC-DAC p50/p95/p99 latency и dropout soak (>=60min), реален AI Stems QA с лицензирани weights и VRAM профили, Rekordbox XML real export-import, подписване с реален сертификат. Без DNS/production промени.
