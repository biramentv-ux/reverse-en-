# VECTOR DJ — професионални приемателни критерии

**Версия на критериите: 1.0, 2026-11-29.** Това са инженерни цели, НЕ отчет за постигнати стойности. Реалната функционалност остава ограничена от `docs/ACCEPTANCE.md` и `docs/PROFESSIONAL-7.md`.

## 1. Четиридеков реален микс и запис

Добавен е `npm run qa:fourdeck`, който управлява действителния `AudioEngine` в Electron, декодира четири локални входа (WAV, MP3, FLAC, AIFF), пуска ги едновременно в loop и записва master с `MediaRecorder` на части на диск. След края FFprobe/FFmpeg проверява формати, продължителност и подозрителни паузи. Резултатите са локални; **никаква музика не се качва в GitHub**.

```powershell
# От apps/vector-dj, след като зависимостите и Electron са инсталирани в корена:
npm run qa:fourdeck -- --wav "D:\Music\a.wav" --mp3 "D:\Music\b.mp3" --flac "D:\Music\c.flac" --aiff "D:\Music\d.aiff" --seconds 3600 --out "D:\QA\vector-fourdeck-001"
```

Нужни са `ffprobe` и `ffmpeg` в PATH, работещ Electron runtime и **четири реални файла, за които имате права на употреба**. Всеки вход е до 256 MiB и минимум 10 s. Изходният WebM и JSON доказателството се записват в избраната папка; съществуващ файл не се презаписва. Скриптът може да се пусне за 10–30 s при настройване, но приемателният режим е **3600 s**.

`npm run qa:media -- --wav ... --mp3 ... --flac ... --aiff ... --recording "D:\QA\mix.webm" --seconds 3600 --report "D:\QA\audit.json"` проверява и **ръчно записан** микс. В този режим не може да докаже, че входовете действително са били възпроизведени от DJ приложението. Подозрителните периоди на тишина **не са автоматично доказателство за dropout**. Медийна структурна проверка != сертификат за uninterrupted audio.

**Критерий за приемане:** действителен 60-минутен четиридеков сет с поне по един реален файл от формат, независим master запис, без неочаквани аудио прекъсвания, декодиращ се файл с правилна продължителност, идентификатори/SHA-256 на входовете, отчетени системни ресурси и повторяемо изпълнение. Предстои измерване на DAC изхода/loopback, понеже браузърният `MediaRecorder` не засича всеки физически dropout.

## 2. Multi-deck beatgrid / continuous sync

**Налична основа:** динамични XML marker-и, beat jump, single beat sync, ограничен tempo-follow. Текущият `AudioEngine.startTempoFollow` изрично отказва включени loops/keylock и някои промени на transport. Това е техническо ограничение, а не скрита готова функция.

**Цел:** sample-clock scheduler за A/B/C/D, промяна на BPM, seek, loop, keylock и leader switch без грешни фази; монотонна позиция и атомарни промени. Приемателен праг: 99-ият персентил на отклонението на beat onset до **2 ms** в поддържаните сценарии при 48 kHz; никакви зацикляния, отрицателни offsets или загуба на звука. Да се изпитат независими real-audio recordings и синтетични маркери. **Непотвърдено.**

## 3. Native/pro audio и ASIO

**Цел:** отделен real-time C++ audio core с backend по избор: WASAPI Exclusive и, когато е разрешено от условията на ASIO SDK/драйвер, ASIO. Никакви блокиращи алокации в audio callback, ring buffers, WASAPI/ASIO устройство и sample clock, мониторинг на underruns/xruns. Browser separate-output не е ASIO.

**Първоначален latency budget (предложени прагове, не измервания):** 48 kHz, 256-frame buffer (5.33 ms за буфер), round-trip input→output p95 до **12 ms**, **0 потвърдени xruns/dropouts за 60 min**; master/cue drift p95 до **1 ms** при общ clock или синхронизация. При две несинхронизирани устройства не се обещава този drift без drift compensation. Да се измери външен физически loopback и журнал на драйвера. **Непотвърдено.**

## 4. MIDI/HID, jog, scratch, DVS/timecode

**Налична основа:** generic MIDI mapping, Learn и synthetic QA. **Приемане:** таблица от конкретни модели (производител, VID/PID, firmware), вход/изход/LED feedback, jog wheel с high-resolution timestamp, scratch surface, unplug/replug, латентност и стабилност. DVS само с разрешена реализация на timecode и съвместими карти; нито proprietary timecode, нито bypass на DRM се копират. **Непотвърдено на физически контролер.**

## 5. Stems

**Цел:** изолирана inference услуга с разрешено за използване разделяне на вокали/барабани/бас/други; локален GPU/CPU fallback, лицензен регистър за модели/тегла, cache и bounded memory. Отчет за обработка (real-time factor и VRAM), отделен blind listening test и метрики върху лицензно допустим dataset. **Няма интегриран и проверен stems backend.**

## 6. Rekordbox XML, библиотека и migration

**Налична основа:** собствен XML parser, import/export и IndexedDB, конфликти между табове и backup за crates. **Приемане:** export от реален Rekordbox → import във VECTOR → промяна на cue/loop/grid → export → re-import в тестов Rekordbox профил; 100% от поддържаните полета сравними по спецификация, никаква загуба на аудио/плейлисти, миграция на schema с откат, атомарна backup/restore операция и доказани failure-injection сценарии. **Не е потвърдено пълно реално round-trip изпитване.**

## 7. Release, update, rollback, security

**Налична основа:** Electron portable пакет и manifest на файловете. Новият инструмент `npm run qa:windows-integrity -- --package "D:\VECTOR\VECTOR DJ Studio-win32-x64" --manifest "D:\VECTOR\build-manifest.json"` проверява SHA-256 за **всеки** файл, липсващи/нови файлове, дублирани пътища и символни връзки.

Това **не е цифров подпис**. Подписът трябва да се проверява отделно с Windows Authenticode и действителен доверен сертификат. Следват инсталатор (MSIX/WiX/NSIS според лиценз), подписване на артефакти и update feed с подписани версии, side-by-side smoke test на чист Windows 11, rollback при failure, миграция на потребителски данни без загуба и crash/recovery с реален запис. **Няма потвърден подписан installer или update/rollback.**

## Статус и доказателства

| Компонент | Реализирано в този етап | Проверка |
| --- | --- | --- |
| Реални WAV/MP3/FLAC/AIFF | FFprobe/FFmpeg входен и записен одит | Изолиран тест с реално кодирани кратки fixtures: PASS |
| 4-deck Electron real-time QA | QA runner, локални файлове, chunked MediaRecorder, JSON отчет | Кодът е добавен, **не е изпълнен** на тази машина |
| Windows package integrity | Стрийминг SHA-256 валидатор с fail-closed правила | 5 локални Node теста: PASS |
| QA unit tests в репото | Валидация на manifest, codec probing, silence-reporting | Добавени, пълно repo npm test: НЕПОТВЪРДЕНО |
| Beatgrid/keylock/ASIO/DVS/stems/library/installer | По-горе са критерии за разработка и приемане | NOT COMPLETED |

GitHub Actions продължава да връща failure без изпълнени job steps; необходим е достъпен runner. Машината DyrakARMYS е offline, следователно няма физически Windows/DJ controller acceptance в този етап.
