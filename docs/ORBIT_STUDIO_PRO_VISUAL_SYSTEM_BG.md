# ORBIT Studio Pro · Visual System v28

Дата: 29 ноември 2026 г. Проект: \`biramentv-ux/reverse-en-\`.

## Цел

Професионално четлив DJ интерфейс за четири дека, миксер, пултове с ефекти и музикална библиотека. Това е **собствен визуален дизайн**, опиращ се на общи доказани интерфейсни модели. Не копира лога, шрифтове, SVG, активи, оригинални изображения, CSS или защитени търговски елементи на NI/AlphaTheta/Serato.

## Официална функционална референция

- [Traktor Pro 4](https://www.native-instruments.com/products/traktor-pro): адаптивен интерфейс, waveform/deck layout, четири канала, основни и разширени контроли.
- [Traktor Preferences / Deck Layout](https://docs.native-instruments.com/ni-tech-manuals/traktor-pro-manual/en/preferences): Full/Advanced/Small/Micro layout принципи.
- [rekordbox 7 Overview](https://rekordbox.com/en/feature/overview/): Performance, подготовка на библиотека, големи waveforms, различни подредби.
- [rekordbox 7 launch](https://www.pioneerdj.com/en/news/2024/introducing-rekordbox-ver-7/): тъмен режим, групирани контролни секции, четлива библиотека.
- [Serato DJ Pro Display Modes](https://support.serato.com/hc/en-us/articles/225122768-Display-Modes): четири дека, режими с фокус върху музикалната библиотека.

Важна граница: професионалният **визуален стил** не доказва идентични аудио алгоритми, DVS, HID, CDJ, OneLibrary, cloud streaming или сертификация на конкретен хардуер.

## Променени работни зони

| Работна зона | Реализация |
|---|---|
| Header/nav | Компактен заглавен ред, ясно активно меню, по-четим мастър измерител, контрастни действия |
| Waveform Overview A–D | По-четими четири цветни канала, фиксирана централна позиция, по-добро разстояние и ясно видима граница на активния канал |
| Decks A–D | Силна визуална идентичност, различни акцентни цветове, консолни цифри и четими имена, BPM, elapsed/remaining |
| Jog indicators | По-плътни кръгови индикатори с ясни граници, без промяна в реалния BPM/tempo state |
| Transport, cue, loop | Йерархия Play/Sync/Cue, видими активни състояния, по-големи клавиатурни focus индикатори |
| Mixer | Отделени EQ канали, фейдъри и сигнални индикатори; запазва реалните gain/FX/routing контроли |
| Library | Табличен изглед с контрастни редове, фиксирани заглавия, повече видими песни, точен focus/hover, компактна странична навигация |
| Advanced panels | Общи граници, фонове, button sizes за FX, rekordbox Track Suggestion, USB-style export, EDIT, VIDEO, LIGHTING |
| iPhone/малки прозорци | Контроли без отрязване, едноколонен четиридеков изглед при тесен екран, гъвкав header и library |
| Достъпност | \`:focus-visible\`, \`prefers-reduced-motion\`, \`prefers-contrast:more\`, ръчен High Contrast |

## Истински настройки за изгледа

Новият блок се появява до съществуващите \`STYLE\`, \`WORKFLOW\`, \`LAYOUT\` контроли:

- **DENSITY → Studio**: стандартен баланс за подготовка и смесване.
- **DENSITY → Compact**: повече песни и контроли на един екран.
- **DENSITY → Touch**: по-големи интерактивни елементи за сензорен екран.
- **HIGH CONTRAST**: отделна граница на UI елементите, по-ясен текст и активни бутони.

Настройките се запазват като валидирани две стойности в \`orbit.studio.visual.v1\` в browser localStorage. При блокирано хранилище продължават да работят до края на сесията. Не се правят заявки към външен сървър.

## Техническа интеграция

- \`studio-pro.css\`: оригинални дизайнерски правила, основен фокус върху \`body[data-dj-skin="orbit"]\`, също базова типография/контраст за Traktor/rekordbox preset-и; не променя DOM разположението на реалните аудио controls.
- \`studio-pro-design.js\`: безопасна state machine, валидира \`studio/compact/touch\`, \`standard/high\`; присвоява само \`data-studio-density\` и \`data-studio-contrast\`. Няма \`AudioNode\`, \`play()\`, \`fetch()\` или MIDI функционалност.
- \`i18n-bg.js\` и \`i18n.js\`: преведени параметри и accessibility labels на български.
- \`index.html\`: CSS се зарежда **след** основните стилове, а модулът — **след** оригиналните workspace и ORBIT модули.
- \`web-app-shell.json\` и \`service-worker.js\`: 113 проверени локални файла, версия **v28**. Никакви потребителски медии в кеша.
- \`apps/vector-dj/tests/studio-pro-design.test.mjs\`: валидиране, persistence, storage откази, аудио неутралност, BG локализация, PWA allowlist и source design contracts.
- \`scripts/browser-acceptance.mjs\`: реалният Chromium сравнява изчислените CSS стойности преди и след Compact режим, проверява Touch, High Contrast и неизменени transport/music state.

## QA и граници

За визуална приемка при реално устройство са нужни **1440×900**, **1920×1080**, **1366×768**, **390×844** и **430×932**: при тях се проверяват text overflow, фокус на клавиатура, стабилно смесване, преминаване от 2 към 4 дека, touch, playback при рестартиране на раздел и локализирани дълги български етикети. CI проверява браузърната наличност и функционалността, но не се представя за физически тест на контролер, миксер или дисплей.

Няма претенция за пикселна идентичност с лицензирани продукти; визуалното сходство се постига със самостоятелни компоненти и професионални UX принципи.

## Публикуване

PR → ORBIT/VECTOR Ubuntu+Windows, PWA/Chromium, pages build → review → merge → exact tested \`main\` SHA → **само** existing \`orbit-dj-studio\` Vercel production deployment → anonymous HTTPS smoke \`https://orbit-dj-studio.vercel.app/studio/\`. Без промени на DNS, други хостинги и настройки за достъп.
