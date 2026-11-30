# VIDEO → VECTOR DJ: Traktor Pro 4 визуална реконструкция, 2026-11-30

**Източник:** предоставеният от собственика `CameraRecording-1F0B74EF-A960-422B-B1EC-35F4BBA0BD20.mp4`, 117.97 секунди, вертикален телефонен запис 512×910, 30 кадъра/сек. Кадрите са телефонна снимка на Windows лаптоп с перспектива и различни ориентации. Суровото видео не е публикувано в репозиторията.

## 1. Визуални доказателства по времеви отрязъци

| Кадри | Наблюдение от предоставения запис | Какво е приложено |
|---|---|---|
| 00:10–00:18 | TRAKTOR PRO 4 тъмна заглавна лента, тесен FX strip, CPU индикатор и workspace selector; отдолу плътни deck панели | Ниска VECTOR заглавна лента, съществуващ реален FX cockpit и превключвател A/B ↔ A/B/C/D |
| 00:25–00:57 | Основният показан layout е **два дека A/B**, горни хоризонтални overview ленти с маркери, среден тесен миксер, долна библиотека с навигационно дърво | Video reference two-deck CSS grid, съществуващ canvas waveform overview, mixer center, browser tree/таблица |
| 00:31–00:50 | Светлосиви/тъмносиви контролни ленти, малки оранжеви FX индикации, сини избори и положителни маркери по overview; без масивни неонови обвивки | Тъмна slate палитра #202125/#303237/#444448, синьо #3468a1, оранжево #f58b48, циан #25cde4 |
| 01:00–01:55 | Modal **Preferences**, тясно черно ляво меню с **Audio Setup / Output Routing / Input Routing / External Sync / Timecode Setup / Loading / Transport / Decks Layout / Mixer / Effects / Controller Manager** и още; сива дясна област; ярка цианова заглавна лента и червен статус долу | Реален HTML dialog с 24 навигационни категории, цианова лента, ляв скролиращ списък и визуално идентичен тип footer |
| 01:05–01:15 | Timecode Setup и Track Decks настройки | Препратки към наличните VECTOR функции; недоказаните Traktor DVS опции **не се преструват на изпълнени** |
| 01:30–01:40 | Tempo/Sync и други форми с настройки и иконки | Делегиране към действителен VECTOR audio output, Cue, MIDI, FX и deck-layout там, където вече има контрол |

**Граница на доказателствата:** Записът показва предимно незаредени/недостатъчно визуализирани писти. Не може да бъде използван за точно извличане на всички waveform цветни режими, 4-deck Remix/Stems layout, пикселна геометрия без перспектива или всички отворени подменюта. Функционалните права, лицензиране, реалният звук и поведението при физическа конзола не се доказват от видео.

## 2. Нова видео-референтна визуална система

Новият `traktor-video-reference.css` е последният skin слой след съществуващите `traktor-reference.css`, `traktor-cockpit.css` и `rekordbox-seven.css`. Цялата стилизация е ограничена до `body[data-dj-skin="traktor"]` и **не променя** режимите Rekordbox/ORBIT.

`traktor-video-reference.js` създава:
- Персонализиран двудеков изглед `data-traktor-video-view="two"`, който е **изглед, не нов аудио двигател**.
- Пълен четиридеков изглед `"four"`. Старите Deck C/D остават в DOM и не се прекъсват.
- Автоматично връщане към четиридеков изглед, ако някой от скритите декове **започне реално възпроизвеждане**, за да няма незабелязано свирещ Deck C/D.
- Персистиране само на UI избора в `vector.traktor.video.layout.v1` чрез localStorage (без достъп до музикални файлове).
- Preferences **dialog** с 24 категории, компактна навигация и същия контраст като 01:00–01:55.
- Реални proxy контроли за `#output-mode` и `#cue-level` с истински `change` / `input` събития. MIDI, FX, Library и Record shortcut навигират към съществуващи елементи; Record **не се стартира автоматично**.
- Неподдържани Traktor-specific настройки са обозначени като неподдържани, не визуално симулирани като „активни“.

### Визуални токени

- Chrome / header: #343438 → #222328
- Background: #202125, border #414449
- Browser selection: #3468a1
- Warm effect LED: #f58b48
- Preferences title: #25cde4
- Disconnected/reference warning stripe: #b63733

Това е *реконструкция* по кадри. Оригинални TRAKTOR шрифтове, лога, текстури, waveforms, изображения, оригинален UI код и бъгове не се копират. Брандът остава VECTOR.

## 3. Архитектура и клиенти

| Client | Състояние на новия визуален слой |
|---|---|
| Web / PWA (desktop) | Зареждане на последния CSS и JS skin слой през `index.html`; в Traktor режим прилага двудеков view |
| Windows/macOS/Linux desktop | Ако Electron/desktop използва същия публичен `index.html`, получава същия DOM skin; desktop audio backend остава непроменен |
| Android/iOS web wrapper | Offline shell включва 2-та нови файла; layout се адаптира чрез responsive CSS |
| Mobile paired remote `mobile.html` | Споделя тъмносивата палитра и цветове на дековете; остава **touch-first**, без да имитира некоректно desktop аудио |

Shell manifest: **141 файлове**. Service worker: `vector-studio-shell-v42-traktor-video`. Pages, Android, iOS required-assets тестовете проверяват новия слой.

## 4. Ограничения, проверка и приемане

Твърдението **„100% визуално сходство“ не е измерено**. Телефонният запис няма перпендикулярен screenshot, изкривен е от перспектива и не демонстрира всички страници. Реална точност като 95%, 99% или 100% изисква:

1. Директен screenshot на Traktor Pro 4 при точно известна резолюция, DPI, мащаб, режим, настройки и OS.
2. Screenshot от VECTOR DJ при същите условия.
3. Автоматичен pixel-diff + ръчна проверка за геометрия, щрихи, type metrics, hover/focus и достъпност.
4. Browser QA на 1920×1080, 1366×768, 1280×720 и мобилна ширина; без скрити активни декове, празна таблица без измислени записи.
5. Физически и функционални тестове на Traktor/NI се извършват **отделно**. Визуалната близост не доказва factory MIDI/NHL, DVS, ASIO, Motorized Jog или Cue 3/4.

Технически smoke tests:
```sh
node --test apps/vector-dj/tests/traktor-video-reference.test.mjs
node --test tests/pages-build.test.mjs tests/public-release.test.mjs
node scripts/build-pages.mjs
```

**Обратимост:** Модулът не променя audio engine; преминаването към друг DJ skin напълно премахва визуалните overrides чрез `body[data-dj-skin]`, а `destroy()` премахва допълнителните DOM елементи и listeners.
