# Estella → VECTOR DJ: селективна интеграция на интерактивни UI компоненти

**Статус:** реализирана независима интеграция на два малки модула от отворения код на Estella, **не** вграждане на целия game engine.

**Произход:** `esengine/estella` на GitHub, фиксиран upstream commit `36d22aa440674a380f218086a2eff8a4f3942b91`, лиценз Apache-2.0.

- `sdk/src/ui/binding/signal.ts` → `apps/vector-dj/public/estella-ui-kit.js` (`signal()`, JS адаптация).
- `sdk/src/ui/collection/kinetic-scroll.ts` → `apps/vector-dj/public/estella-ui-kit.js` (`KineticScroll`, JS адаптация).
- Оригинал: https://github.com/esengine/estella/tree/36d22aa440674a380f218086a2eff8a4f3942b91
- Лиценз: https://github.com/esengine/estella/blob/36d22aa440674a380f218086a2eff8a4f3942b91/LICENSE
- Авторски права: **Copyright (c) 2024-present ESEngine Team**. Запазени са SPDX заглавието, авторството и отбелязването на промените. Лицензът Apache-2.0 на основния проект покрива този код; външни third-party ресурси и редакторът на Estella не се разпространяват.

## Защо тези два модула

Estella има C++/WebAssembly render core, ECS, графичен editor и игрови системи. Включването на целия engine в DJ клиента би добавило голям бинарен runtime, изцяло нов жизнен цикъл и потенциално съревнование за GPU / CPU с latency-sensitive аудио обработката. Не са полезни физика, сценичен граф, 3D shader компилатори, multiplayer и игрови assets само за DJ навигация.

Двата избрани **самостоятелни** модула дават реална полза:

1. **Signals**: обновяване на избрания дек, неговите реални метаданни и статус само при промяна. Няма дублиране на audio engine и не се създават измислени музикални събития.
2. **KineticScroll**: естествено хоризонтално плъзгане на картите A/B/C/D при телефон, таблет или малък desktop екран, с инерция и прекратяване при край или скрита страница.

## Как работи интерактивният панел

`estella-performance-hud.js` регистрира **сгънат по подразбиране** панел `LIVE DECK NAVIGATOR`. Намира се над Sampler в основния `/studio/` екран.

- **Четири действителни дека:** картите показват информация от `#deck-a`…`#deck-d`; никога не създават нови аудио декове.
- **Metadata:** четене на заглавие, BPM, musical key, изминало време, Play/Ready и PFL от реалните контроли.
- **Seek progress:** четене на позицията от реалния `.seek` диапазон. Не се прави недоказана обработка на акустична честота, FFT или Beatgrid.
- **Избор и навигация:** click/tap върху карта, стрелки/Home/End при фокус върху панела, `FOCUS DECK` превърта към реалния дек без да стартира звук.
- **Изрични действия:** `PLAY/PAUSE`, `CUE`, `PFL` и `−4/+4 BEATS` задействат `.click()` на съществуващите VECTOR контроли **само след натискане**. Disabled състоянията на оригиналните бутони се спазват.
- **Никакви автоматични действия със звук:** отварянето/създаването на панела само показва информация.
- **Изолация:** CSS стиловете са в собствен `.estella-performance-hud` и ограничени под-селектори; Traktor има само козметичен override. Rekordbox/ORBIT не се заменят.
- **Производителност:** read-only обновяване на всеки 350 ms **само докато панелът е отворен и видим**; затваряне на таймери при скриване/унищожаване. Touch инерцията използва `requestAnimationFrame` само по време на движение. `prefers-reduced-motion` изключва инерционната анимация.
- **Сигурност:** никакви външни скриптове, CDN, runtime eval, нови мрежови разрешения или native/HID команди.

## Публикуване и тестове

Клиентите, които ползват общия `apps/vector-dj/public/index.html` (browser/PWA, Electron, Android/iOS web shell), зареждат същия модул. Mobile remote `mobile.html` е отделно, с оригиналните си контроли, и **не** зарежда този панел.

Източниците са точно 3 нови офлайн файла:
- `estella-ui-kit.js`
- `estella-performance-hud.js`
- `estella-performance-hud.css`

Новият shell manifest съдържа **144 файла**, worker версия `vector-studio-shell-v43-estella-hud`.

Проверка:
```sh
node --test apps/vector-dj/tests/estella-performance-hud.test.mjs
node --test tests/pages-build.test.mjs tests/public-release.test.mjs
node scripts/browser-acceptance.mjs
```

**Без фалшиви обещания:** това е функционално интегриране на два Apache-2.0 UI примитива от Estella и на нов навигационен компонент, а не „Estella engine работи вътре в VECTOR DJ“. Няма нова FFT обработка, GPU-renderer, native 3D или нов DJ функционален DSP алгоритъм. Реалната latency-safe обработка на звук остава при текущия VECTOR engine.
