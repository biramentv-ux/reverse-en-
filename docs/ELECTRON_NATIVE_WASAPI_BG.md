# VECTOR DJ: Electron → C++20 WASAPI интеграция на реални WAV файлове

Дата: 29.11.2026. Pull Request #36.

## Реализиран процес

1. Windows Electron: File → Play 1–4 native WAV decks (WASAPI beta). Потребителят избира локални WAV файлове (последователност A/B/C/D).
2. Отделен диалог потвърждава native възпроизвеждането; без това действие не се стартира процес.
3. Основните Web Audio декове се паузират и Electron browser output се заглушава, докато native сесията е активна.
4. Electron Main стартира конкретен vector_wasapi_probe.exe с shell=false, без Node разрешения за renderer. Файлът е извън asar и влиза в SHA-256 manifest.
5. C++ StereoWavReader чете файлове от диск извън аудио callback; поддържа само RIFF WAV, 48 kHz, stereo, PCM16 или IEEE_FLOAT32. Всеки WAV е ограничен до 2 GiB.
6. Отделен feeder подава до четири дека към съществуващия SPSC RealtimeMixer, който изходно използва event-driven WASAPI Shared. Stop от менюто прекратява native процеса.
7. Web/PWA остава в Web Audio, без Windows процеси или достъп до локални файлове извън браузърното разрешение.

## Сборка и тестове

В Windows PowerShell, от корена на репото:

    cd apps\vector-dj
    npm run pack:win

Пакетирането компилира C++ чрез CMake/MSVC и включва native Windows executable като извън-asar ресурс. При липсваща компилация пакетът отказва да се създаде. За пряка диагностика:

    cmake -S apps/vector-dj/native -B apps/vector-dj/native/build
    cmake --build apps/vector-dj/native/build --config Release
    ctest --test-dir apps/vector-dj/native/build -C Release --output-on-failure

    .\apps\vector-dj\native\build\Release\vector_wasapi_probe.exe --shared --rate=48000 --buffer=256 --seconds=60 "--deck-a=C:\Music\demo-48k-stereo.wav"

## Ограничения, които не бива да се представят за готови

Това още не заменя главния AudioEngine: native пътят зарежда WAV от отделен file dialog, а не от стандартните cue/play/deck бутони на Web Audio. Няма native scratch, beatgrid, keylock, tempo sync, FX graph, реална dual-device cue карта, ASIO, DVS timecode, физически MIDI/HID профили или AI separator inference. Етапът не означава пълна XML съвместимост и подписан инсталатор. Native output на избрания реален аудио интерфейс още не е проверен на физическа машина. Има лимит 3600 секунди и липсва realtime resampling на WAV с различна честота.

За 100% приемане остават: audio scheduler с атомарни seek/loop/cue, bounded IPC от съществуващите UI декове, WASAPI input и multi-device дрейф, независим ADC→DAC loopback, разрешена ASIO реализация с реален драйвер, jog/HID mapping, законен DVS timecode и calibration, лицензирано AI stem inference, пълно недеструктивно XML round-trip и подписан Windows installer с upgrade/rollback.

Автоматичните Windows/Linux C++ тестове, Node интеграционни тестове, реален Electron package и installer CI са отделни acceptance gates. Те не удостоверяват физическо аудио без dropout. Няма DNS промени, качване на лична музика или включване на proprietary DJ протоколи.
