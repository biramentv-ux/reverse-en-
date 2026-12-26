> **Актуализация на пълния каталог (2026-11-29):** [Продуктовата таблица на Native Instruments](https://www.native-instruments.com/products/traktor-pro/) изрично показва **43 Available Effects + 9 Mixer/Channel Effects**. [Онлайн Effect Reference](https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/effect-reference.html) описва подробно само **31 Deck FX**. VECTOR вече има **43 selectable Deck FX + 9 Mixer FX**, но **12-те допълнителни** са реконструирани чрез [NI статия за Filter:92](https://www.native-instruments.com/blogs/blog/how-to-use-mix-effects-with-traktor) и [исторически списък от Traktor MIDI mapping community](https://maps.djtechtools.com/mappings/8878), както и [Macro FX описания от DJ TechTools](https://techtools.zendesk.com/hc/en-us/articles/202165534-NEW-MACRO-FX). Те са **кандидати за съответствие, не е потвърдена еднаквост с FX selector на актуалния Traktor Pro 4**. Това са самостоятелни VECTOR DSP approximations, не NI sound-identical реализации.

> 📚 **Документация:** [DyrakArmySTUDIO Wiki (Markdown)](wiki/Home.md) · [Съдържание](wiki/_Sidebar.md) · [Публикуване в GitHub Wiki](wiki/Wiki-Publishing.md) · [Studio Pro/BG](wiki/Studio-Pro-and-Localization.md) · [Публична бета и версии](wiki/Public-Beta-and-Releases.md). Wiki е отделно Git хранилище; подготвените Markdown страници са в `wiki/` и се публикуват отделно чрез `scripts/publish-wiki.ps1`.

> **Публична бета и HTTPS тест:** [Инструкции за публикуване](docs/PUBLIC_BETA_DEPLOY_BG.md) · [Автоматичен live smoke workflow](.github/workflows/public-https-smoke.yml) · [Докладване на проблем](https://github.com/biramentv-ux/reverse-en-/issues/new). Изходният код и статичният gh-pages клон сами не доказват активен публичен домейн. Всяка достъпна production инсталация се потвърждава с реална HTTP проверка, без login.

> **DyrakArmySTUDIO — официален сайт:** [dyrakarmy.eu](https://dyrakarmy.eu/) · [VECTOR DJ онлайн](https://dyrakarmy.eu/studio/) · [GitHub Pages настройка](docs/GITHUB_PAGES_BG.md). Домейнът трябва да бъде активиран в GitHub Pages и DNS, преди тези адреси да станат достъпни. Браузърната версия не включва нативни ASIO/Ghidra/REA услуги.

# ORBIT DJ Studio

Собствено локално DJ приложение. Дългосрочният функционален ориентир е Serato DJ Pro; текущата версия 0.8 е начало на реализацията, не пълно покритие на функциите му.

## Стартиране

Отвори `start.cmd`, после http://127.0.0.1:4317 в Chrome. Нужен е Node.js 20 или по-нов. За стартиране са достатъчни готовите локални файлове. За възстановяване на външния аудио процесор и инструментите за разработка използвай `npm.cmd ci --ignore-scripts` и `npm.cmd run vendor:audio`.

Алтернативно:

```powershell
npm.cmd start
```

Сървърът слуша само на `127.0.0.1` и предоставя само папка `public/`. Папката `tools/` и локалните музикални файлове не се предоставят през сървъра. Портът може да се зададе чрез `PORT`; `start.cmd` използва стандартния 4317.

## Използване

1. Зареди оригинален demo loop чрез A/B/C/D, или избери Import tracks за собствена музика.
2. Пусни нужните декове A/B/C/D, настрой HIGH/MID/LOW, нискочестотния филтър и силата на каналите.
3. Смесвай с кросфейдъра. BEAT SYNC изравнява темпото и фазата спрямо избрания работещ SYNC LEADER; стартира следващия дек, ако е спрян. Това е еднократно подравняване. След промяна на темпо/позиция задействай отново. SET BEAT 1 задава началото на мрежата; − / ＋ го местят през 10 ms. Q поставя новите cue точки върху най-близкия удар, без да отлага задействането им.
4. Осемте cue бутона записват текущата позиция при първото натискане и прескачат до нея при следващото. Shift + натискане изчиства точката.
5. LOOP 1/2/4/8/16 започва цикъл от текущия удар според зададения BPM. Повторно натискане или OFF го спира.
6. Record mix записва стерео master изхода като WebM/Opus или Ogg/Opus според браузъра. Спри записа и натисни Save recording. Лимитът е 20 минути за запис; запази файла преди презареждане.
7. Audio → Split cable включва ляв моно канал за слушалки и десен моно master. Нужен е DJ splitter кабел. PFL избира дека за предварително слушане, независимо от каналния фейдър, кросфейдъра и master volume. В нормален стерео режим PFL не излиза в колоните. Записът винаги съдържа само стерео master.

Всеки дек има темпово ECHO и ROOM реверберация. RESET FX изчиства ефектите. Sampler панелът зарежда откъси 0.05–30 s от библиотеката в четири pads, с режими One shot, Loop toggle и Gate, отделни ниво и Master/Headphones маршрут. QUANTIZE (Off / 1 beat / 1 bar) подравнява пускането и спирането на loop по свирещия SYNC LEADER; LOOP SYNC → Key lock държи loop в темпото на leader-а без смяна на височината (до ±16%, цял брой удари, семпъл с BPM; изисква 48 kHz). Подробности и доказателства: [docs/FX_AND_SAMPLER.md](docs/FX_AND_SAMPLER.md).

Клавиши: `1`/`2`/`3`/`4` пускат или спират съответния дек; `Z`/`X`/`C`/`V` задействат sampler pads; `Space` спира дековете и семплите (FX опашките затихват естествено). Клавишите не действат в полета за редактиране или отворени диалози.

## Съхранение и ограничения

- Файловете, BPM, favorites и cue точките се запазват в IndexedDB на текущия браузър и адрес. При забранено/запълнено хранилище се показва предупреждение и сесията продължава в паметта.
- Максимум 80 MB за файл и 300 MB за библиотеката в тази версия. Декодираните файлове използват повече RAM от оригиналите.
- Кодеците зависят от браузъра. Проверка с WAV е подготвена, но автоматизираният избор на файл засега е блокиран от разрешение на Chrome разширението.
- Автоматичният BPM е приблизителен, с обхват на оценката около 80–160 BPM; редактирай стойността или използвай TAP при грешно разпознаване.
- KEY запазва височината при промяна на темпото в ±16%. Пусни/изключи KEY при спрян дек. Обработеният старт подготвя около 90 ms аудио и използва измерена компенсация; фазата не е sample-perfect. Контекстът работи при 48 kHz. Без KEY скоростта променя и височината.
- Непрекъснат sync lock, отложено задействане на cue/sample върху удар, sampler банки и стрийминг още не са реализирани. За ASIO, DVS и stems виж разделите по-долу и ограниченията им.
- Няма твърдение за готовност за сценична употреба или за съвместимост със Serato контролери/библиотеки.

## Проверки

```powershell
npm.cmd test
```

Отвори http://127.0.0.1:4317/qa.html и Run audio checks за 41 проверки: реален аудио граф и transport чрез OfflineAudioContext, плюс действителен MediaRecorder и декодиране на записите. Те включват headphone preview, разпределение на каналите, EQ, кросфейдър, key lock при ±16%, tempo changes, обработени/необработени sync двойки, FX timing/tails, четири sampler pads, routing, retrigger, trim и изчистване на буфери. Не заместват тест на физически аудио устройства.

Текущи доказателства и оставаща работа: [docs/STATUS.md](docs/STATUS.md). Официални външни проекти: [docs/TOOLS.md](docs/TOOLS.md), с точни ревизии в [tools/catalog.json](tools/catalog.json).

Първоначалната оценка на SoundTouchJS е запазена в `/keylock-probe.html`; текущата интеграция и ограниченията са описани в [docs/KEYLOCK.md](docs/KEYLOCK.md). Допълнителна Node проверка на upstream кандидата: `npm.cmd run check:keylock` (алгоритмичен harness, не браузърен аудио тест).

MIDI панелът предлага Learn, soft takeover, relative encoders, запазване и JSON обмен на mapping. 42/42 Node и 12/12 допълнителни Chrome MIDI UI проверки минават със синтетичен MIDI вход. Физически контролер и браузърно разрешение още не са проверени. Подробности: [docs/MIDI.md](docs/MIDI.md).


Четирите дека и LEFT/RIGHT/THRU mixer routing са описани в [docs/FOUR_DECKS.md](docs/FOUR_DECKS.md). Текущи проверки: 42/42 Node, 41/41 browser audio и 12/12 MIDI UI със синтетичен вход.



Колекциите (crates) вече поддържат избор на песни, собствен ред, преименуване, премахване на членство, запазване и JSON backup. Подробности и ограничения: [docs/CRATES.md](docs/CRATES.md). Аудио графът е непроменен; 41/41 audio проверки са от версия 0.7, а 42/42 Node и 12/12 UI са проверени за 0.8.



## Уеб версия / PWA (2026-11-29)

VECTOR DJ включва browser install manifest, икони, Service Worker с 45 строго ограничени app файла, контрол на браузърното съхранение и отчет на Web Audio/MIDI/recording API. Кодът е в `apps/vector-dj/public` и `gh-pages`.

**Важно:** PWA не е native iOS/Android приложение, не предоставя ASIO и не е сертифицирана 100% функционалност. Виж [уеб приемателните критерии](docs/WEB_APP_ACCEPTANCE_BG.md), [Wiki за Android/iOS](wiki/Web-App-and-Mobile.md) и [тестовете](tests/web-pwa.test.mjs).

## Продължение на уеб разработката: архив, SYNC ALL, stems и 60-минутен запис

Добавени са [пълен преносим архив с аудио и SHA-256](apps/vector-dj/public/full-backup.js), [общ аудио-clock SYNC ALL](apps/vector-dj/public/sync-schedule.js), [четириканален playback на предварително разделени stems](apps/vector-dj/public/stem-stage.js), [bounded запис директно към файл](apps/vector-dj/public/record-to-file.js) и [локален iOS/Android browser self-test](apps/vector-dj/public/web-device-check.js). Пълна функционална и хардуерна приемателна проверка **все още не е потвърдена**. [Статус и критерии](docs/WEB_IMPLEMENTATION_2026-11-29_BG.md).

### AI separation, adaptive sync и реално измерим едночасов тест

Уеб версията има [локална 4-stem ONNX inference в браузъра](apps/vector-dj/public/ai-stems-onnx.js), [WAV export на stems](apps/vector-dj/public/stem-wav-export.js), [адаптивен AUTO SYNC](apps/vector-dj/public/adaptive-sync.js) и [60-минутна Electron QA команда](apps/vector-dj/scripts/four-deck-soak.mjs), която проверява и AudioWorklet callback continuity. Не включва моделни тежести или музика. **Невронно разделяне с истински модел, безшевност и physical no-dropout статус не са потвърдени**. [Техническо ръководство](docs/AI_STEMS_SYNC_SOAK_BG.md).

### Реална браузърна проверка: 13/13 PASS

[GitHub Actions #46204113633](https://github.com/biramentv-ux/reverse-en-/actions/runs/46204113633) успешно проверява статичния VECTOR DJ пакет в истински Chromium: четири дека, Web Audio, WAV и IndexedDB, пълен архив/restore, четири stems, MediaRecorder WebM/Opus, офлайн PWA и офлайн възпроизвеждане на внесено локално аудио. [Сценарии, JSON отчет и ограничения](docs/WEB_BROWSER_ACCEPTANCE_BG.md). **Този успех не удостоверява 100% платформи или реални ASIO/MIDI/DVS устройства.** GitHub Pages трябва да се активира отделно от Settings → Pages.

## Traktor Pro 4 FX reference — 31 Deck FX + 9 Mixer FX

VECTOR браузърното DJ приложение вече включва **31 документирани Deck FX** и **9 Mixer FX избора** като самостоятелни Web Audio/AudioWorklet **приблизителни** алгоритми; има `Single`, `Group (3 FX)`, Wet/Dry, основни параметри, Reset, отделни FX панели на четирите дека и MIDI targets. **Няма копирани NI DSP алгоритми и звукът не е доказано идентичен с Traktor Pro 4.** Оригиналните Freeze/Pattern/Insert/Send/Post-Fader поведения остават непълни.

**[FX матрица и официални източници](docs/TRAKTOR_PRO_4_FX_MATRIX_BG.md)** · **[Реален Chromium browser acceptance: 15/15 PASS](https://github.com/biramentv-ux/reverse-en-/actions/runs/46205191112)**, включително активиране на всички 31+9 FX и измерена DSP промяна на 11 ефектни семейства.

### Глобални FX Units 1–4 с независимо маршрутизиране

VECTOR включва **четири реални глобални FX Units** с присвояване към всеки дек A–D, `Single`/`Group`, **Insert pre-fader**, **Post-Fader** и **Internal AUX Send (wet-only)**. Всяка единица има отделни настройки и общ контрол над отделни DSP процесори на присвоените декове. FX настройки са валидирани, съхраняват се локално и са част от пълния архив на библиотеката. **Internal AUX не е хардуерният External Send на Traktor.** [Техническа спецификация](docs/FOUR_GLOBAL_FX_UNITS_BG.md) · [Chromium 17/17 PASS](https://github.com/biramentv-ux/reverse-en-/actions/runs/46206580684).

### Обективно сравнение на Traktor vs VECTOR звук

Включен е **[FX WAV reference comparator](docs/FX_AUDIO_REFERENCE_QA_BG.md)**: `npm run qa:fx-reference -- --reference Traktor.wav --vector VECTOR.wav`. Измерва времево отместване, RMS грешка, корелация, точни PCM проби и издава JSON отчет. Използват се само собствени разрешени аудиозаписи; **никаква NI собственическа DSP реализация или референтен звук не се доставят**. Реалната Traktor/Vector идентичност не е установена без подадени записи.

## Flexible beatgrid

В Advanced изгледа: **+ MARKER** започва нова темпо секция от позицията на възпроизвеждане (първи удар от такт); BPM полето/TAP и − / ＋ редактират само текущата секция; **✕ FLEX** маха ръчните маркери. Маркерите се изнасят в Rekordbox XML. **AUTO GRID** търси темпо промените сам при песни с ясен ритъм и презаписва ръчните маркери; провери резултата по waveform-а.

## Stems в дековете

Спри дека → **STEMS…** → избери 4 файла (vocals, drums, bass, other) на заредената песен. Бутоните VOC/DRM/BASS/OTH правят mute (Shift = solo), плъзгачите сменят нивото; cue, loop, sync и key lock важат за всички заедно. **✕** връща оригинала. Stem-овете не се запазват след презареждане; временният reverse е изключен, докато са заредени.
