# Тестове, качество и професионално приемане

## Пълна проверка на Node приложенията

```powershell
# От корена: ORBIT
npm.cmd test

# От VECTOR директория
cd apps/vector-dj
npm.cmd test
npm.cmd run test:coverage
npm.cmd run qa:native
```

`qa:native` изисква CMake и C++20 компилатор. `test:coverage` измерва JavaScript покритие; **100% от изпълнените редове не означава пълно DJ функционално покритие**.

## Реално аудио

За приемателен четиридеков тест с истински входове (включително 60-минутен режим):

```powershell
npm.cmd run qa:fourdeck -- --wav "D:\Music\a.wav" --mp3 "D:\Music\b.mp3" --flac "D:\Music\c.flac" --aiff "D:\Music\d.aiff" --seconds 3600 --out "D:\QA\fourdeck"
```

Сценарият използва Electron, FFmpeg/FFprobe и `AudioEngine` за възпроизвеждане и запис на Master. Наличието на този test runner **не доказва**, че едночасов реален сет е бил проведен успешно на Windows.

`qa:media` може да провери кодеците, размера, продължителността и SHA-256 на входовете и записа. Само FFmpeg анализ не може да докаже, че сигналът от физическия аудио изход е без прекъсвания.

## Тестове по клас

| Клас | Примери | Какво доказва |
| --- | --- | --- |
| Unit | BPM, beatgrid, XML, MIDI mapping | Коректност на конкретни изчисления |
| Integration | AudioContext test harness, IndexedDB, UI | Поведение при свързани софтуерни компоненти |
| Recording | FFmpeg/FFprobe, WebM/Opus | Валиден запис и определени аудио свойства |
| Performance | 60 минути, ресурси, xruns | Стабилност само при действително изпълнение |
| Hardware | ASIO/WASAPI, контролери, DVS, loopback | Реална съвместимост и измерена латентност |
| Release | Clean Windows 11, checksum, signing, rollback | Проверим пакет и безопасна инсталация |

## GitHub Actions

Репото съдържа `.github/workflows/verify-projects.yml`, но регистрирани изпълнения са приключвали **преди да получат runner**. Това не е успешна CI проверка. Провери [Actions](https://github.com/biramentv-ux/reverse-en-/actions), разрешенията и фактурирането.

## Definition of Done

За всяка функция: писмена спецификация → код → unit/integration тестове → реални OS/хардуерни тестове при нужда → отчет → review. Не използвай етикет **PASS** без съответното проверимо доказателство.

Източници: [Quality gates](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/QUALITY_GATES_BG.md) и [VECTOR QA](https://github.com/biramentv-ux/reverse-en-/blob/main/apps/vector-dj/docs/PRO_ACCEPTANCE_GATES_BG.md).
