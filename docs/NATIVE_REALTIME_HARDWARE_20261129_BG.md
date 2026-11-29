# ORBIT / VECTOR: професионален native audio и хардуерен етап (29.11.2026)

## Критерий за пълно покритие

**„100%“ не е измерен или постигнат статус.** Следващият релийз трябва да мине отделни реални приемателни тестове за всички функции с точните посочени устройства, версии на драйверите, измерен вход/изход и инсталатор. Node тестове, симулирани DVS кадри и успешно компилиране НЕ доказват стабилност пред публика.

## Действително включено в този етап

| Област | Реализирано | Остава |
| --- | --- | --- |
| C++20 DSP | 4 независими входни SPSC стерео опашки, микс A/B/C/D, gain, първичен LPF, PFL, crossfader, отделни master/cue логически буфери | SDK/API връзка с Electron; time-stretch, EQ, FX graph, scratch resampling, DVS transport и гаранции за multi-device clocks |
| Windows звук | Реален opt-in event-driven WASAPI render, Shared/Exclusive, 32-bit float stereo с отказ при неподдържан формат, MMCSS, доклад за драйверния буфер | Реален Windows 11 sound card тест; audio capture/loopback; устройствен selector; latency calibration; exclusive buffer alignment fallback |
| ASIO | Няма вграден ASIO SDK, няма фалшив ASIO backend | Преглед на лицензите, отделен SDK adapter, device enumerate, buffer switching, sample position, callbacks и физически картов тест |
| Измервания | Render callback CPU p95/p99 и max, крайни срокове, event gaps, ring under/overflow; offline корелационен оценител | Физически round-trip от кабел/ADC/DAC; независима регистрация на xruns; 60-min no-dropout QA на конкретни драйвери |
| DVS | Generic quadrature phase/direction tracker за разрешен сигнал | Real stereo input, calibration, noise/error policy, signed timecode position, supported timecode and device tests |
| Jog/scratch | Generic 14-bit timestamp counter с unwrap, velocity и reject на discontinuity | Контролерни профили, VID/PID/firmware, HID/MIDI reports, pressure/touch scratch, LED feedback, hotplug |
| Stems | 4 независими gain/mute/solo буфера на общ render clock | Лицензиран локален AI separator/inference worker, GPU/CPU scheduler, качество/памет/latency и интеграция със същия аудио граф |
| XML | Съществуващ XML import/export; добавен независим fail-closed семантичен audit с отделни разлики за непознати XML възли, XML folders, cue/grids/marks, track attrs и playlist order | Еталонни XML файлове от реален rekordbox, пълна йерархия/unknown extension lossless и round-trip обратно в тестващ Rekordbox |
| Windows installer | Inno Setup проект + PowerShell builder, който първо проверява SHA-256 целостта на пакет; per-user, стабилен AppId, запазване на userData | Реално компилиран и пуснат installer, подписване, чист Windows 11 x64, uninstall/update/rollback, репродуцируем release attestation |

## Измерване на audio latency без смесване на метрики

При 48kHz, 256 frames са 5.333ms **номинална продължителност на един буфер**, не измерен input→output latency. WASAPI IAudioClient::GetStreamLatency връща заявка към драйвера/endpoint за reported stream latency, не разстоянието от ADC до DAC. QPC п95/п99 на callback е CPU execution time, не звукът по кабела.

За професионална QA: фиксиран calibration pattern на физически output; запис на отделен input на същата аудио карта през аудио кабел; независим timestamp alignment и cross-correlation; 10+ повторения за p50/p95/p99; проверка на ADC/DAC clock и sample drift, разлика master/cue, Windows build, драйвер/firmware, sample rate, sample format, CPU DPC/ISR, температура/натоварване и отчет. Нулеви подозрителни event gaps не доказват нулеви DAC dropouts, затова е нужен и независим recording/monitor.

**Целеви прагове, без да се твърди покритие:** 48 kHz / 256 frames, p95 физически round-trip <= 12ms ако устройството позволява, 0 доказани xruns за 60min, master-cue drift p95 <= 1ms при общ clock; отделни граници за независими карти.

## Изпълнение

~~~powershell
# В Windows/Linux работна среда с CMake и C++20:
cmake -S apps/vector-dj/native -B native-build -DCMAKE_BUILD_TYPE=Release
cmake --build native-build --config Release
ctest --test-dir native-build -C Release --output-on-failure

# Само Windows, реално аудио устройство, изрично пускане на тих 440Hz тон:
.\native-build\Release\vector_wasapi_probe.exe --shared --seconds=10 --rate=48000 --buffer=256

# XML safety audit: проверява поддържаните полета и пази оригинала:
cd apps/vector-dj
node scripts/audit-xml-roundtrip.mjs --input "D:\DJ\library.xml" --report "D:\QA\xml-audit.json" --write-xml "D:\QA\roundtrip.xml"

# Inno Setup 6. Изисква построен Electron пакет, валиден build-manifest и ISCC.exe:
powershell -File scripts/build-installer.ps1 -PackageDir "D:\build\VECTOR DJ Studio-win32-x64" -Manifest "D:\build\build-manifest.json"
~~~

CLI XML изходът се създава **само ако** семантичните invariants са запазени; неподдържани XML вложки и flatten на playlist folders водят до FAIL. Поддържаните cue/grid/metadata полета не означават пълно бинарно XML възстановяване.

Инсталаторът трябва да се компилира със собствен Inno Setup 6 на Windows. Създаваният файл е изрично **UNSIGNED** и не е готов за доверено production разпространение. Данните в профила на Electron не се деинсталират. Няма изтегляне на SDK/модели и няма DNS промени.

## Етапи до действително 100% (функционални acceptance gates)

1. **Native audio transport:** source predecode в non-RT worker, atomic launch/seek/loop/scratch, clock-owned sample scheduler за четири дека; реална връзка с отделен Electron Native Node addon или строго изолиран IPC с bounded queues.
2. **ASIO/Device routing:** след одобрение на лицензите, ASIO callback и калибрация; WASAPI capture, multiple channels, master/cue per endpoint, device disconnect/reconnect и drift compensation.
3. **Hardware:** поне два конкретни jog MIDI/HID контролера + DVS timecode и интерфейс с реални phono/line входове, документирани модели, firmware, hotplug, LED feedback, 60min independent validation.
4. **AI stems:** подписан и лицензиран локален модел, off-RT GPU inference, memory cap, caching, per-role validation, CPU fallback и музикални blind listening tests.
5. **XML & migration:** реални exports/imports от rekordbox, nesting/unknown attrs preservation, atomic backups, failure injection и no-loss tolerance.
6. **Release:** reproducible unsigned + signed Windows installers, clean Windows 11, upgrade, rollback, data continuity, Authenticode, SBOM, SHA256 manifests и кодово покритие, измерено отделно.

## Източници на API договори

- Microsoft WASAPI: https://learn.microsoft.com/windows/win32/coreaudio/stream-management
- Microsoft exclusive/event render: https://learn.microsoft.com/windows/win32/coreaudio/exclusive-mode-streams
- IAudioClient::SetEventHandle: https://learn.microsoft.com/windows/win32/api/audioclient/nf-audioclient-iaudioclient-seteventhandle
- Steinberg ASIO licensing: https://www.steinberg.net/developers/
- WiX/Inno изборът е отделен от приложението; използван е Inno Setup 6 без външен installer service.

Никакви proprietary DJ протоколи или ASIO SDK не са копирани в репото. Не се поставя „100% хардуерна поддръжка“ докато няма удостоверени runtime и физически резултати.
