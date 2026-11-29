# VECTOR DJ: приемане на самостоятелното уеб приложение в реален браузър

## Цел

Уеб версията на VECTOR DJ се изгражда от `apps/vector-dj/public/`, а `scripts/build-pages.mjs` генерира **същия** статичен пакет, публикуван в `gh-pages/studio/`. Няма необходимост от Electron, локален Node.js сървър или инсталиран DJ софтуер при използване през правилно конфигуриран GitHub Pages домейн.

**Забележка:** GitHub Pages е статичен хостинг. Браузърните Web Audio, IndexedDB, Web MIDI и File System Access се изпълняват на устройството на потребителя. Няма облачен backend за музикалните файлове и те не се качват автоматично.

## Реални автоматични браузърни проверки

`.github/workflows/browser-acceptance.yml` използва **истински headless Chromium на Ubuntu runner**, Node.js 22 и CDP; не разчита на jsdom/fake-indexeddb.

Проверяват се:

1. Четири дека + реална локална библиотека.
2. Наличието на ключовите UI контроли, включително SYNC ALL, AUTO SYNC, AI ONNX, архив, 60-минутен запис и мобилна диагностика.
3. Реален `OfflineAudioContext` с аудиосигнал и истински IndexedDB.
4. Зареждане на аудиобуфери във всички четири дека.
5. Старт на Web Audio транспорт и SYNC ALL.
6. Генериране на истински PCM WAV, импорт през потребителския file input и запазване на оригиналния Blob в IndexedDB.
7. Пълен архив със SHA-256, restore в **отделна празна IndexedDB** и проверка на възстановените байтове. Основната библиотека не се заменя.
8. Зареждане на четири WAV stem файла в реален Web Audio миксер и възпроизвеждане/пауза.
9. **Реален MediaRecorder master запис** във WebM/Opus, проверка на blob размера и EBML заглавката.
10. Инсталация на Service Worker и проверка на декларирания статичен офлайн кеш.
11. Презареждане на приложението при изключена мрежа **след реално активирана Service Worker регистрация**, последвано от **зареждане и възпроизвеждане на локалния WAV от IndexedDB**, без мрежа.
12. Рендериране на интерфейса при 390 px мобилен viewport.
13. Нулеви необработени browser JavaScript изключения по време на изпитването.

При всеки run се записва JSON отчет с точните резултати и `PASS`, `FAIL` или `UNVERIFIED`. Ако има неизпълнено задължително изискване, browser CI е **FAIL**. Резултатите са в **Actions → Browser Acceptance — VECTOR PWA → Artifacts → vector-real-chromium-acceptance**.

## Локално изпълнение

Необходими са Node.js 22+ и Chromium или Google Chrome.

```powershell
# От корена на reverse-en-
node scripts/browser-acceptance.mjs
```

Скриптът автоматично генерира `_site/`, стартира изолиран `127.0.0.1` сървър, изпълнява browser QA и записва резултатите в `output/browser-acceptance/browser-acceptance.json`.

За специфичен браузърен executable може да се зададе `CHROME_BIN`. Не изпълнява външни услуги, не изтегля музика и не използва реални аудиодрайвери.

## Какво НЕ е потвърдено от Chromium тестовете

- Пълно покритие в **истински iPhone Safari, Android Chrome, Firefox и Safari на macOS**. Емулацията на мобилен viewport не е физически мобилен браузър.
- Наличието на физически HID/MIDI контролер, DVS/timecode, независим master/cue, ASIO/WASAPI и измерен round-trip latency.
- Безшевен и sample-accurate continuous sync при всички комбинации от dynamic beatgrid, keylock, loop, seek и scratch.
- Реално **ML stem separation** с лицензирани моделни тежести и SDR/SI-SDR качество. ONNX pipeline има тестове за I/O, но истински модел и измерване са отделни.
- Непрекъснат **60-минутен физически сет** с външен loopback recorder и потвърдена липса на dropout.
- Автоматична cloud синхронизация на библиотеката или нативни iOS/Android пакети.

Тези изисквания не трябва да бъдат отбелязани като PASS само защото UI или API съществува. **100% от 12 конкретни browser smoke checks не е 100% функционалност на DJ софтуера.**

## GitHub Pages и dyrakarmy.eu

Публикуваният `gh-pages` клон съдържа `CNAME`, landing page и `studio/`, но при последната проверка GitHub API връщаше `has_pages: false`. Това означава, че **сайтът не е потвърден като активен**.

**Необходими собствени действия:**

1. В GitHub акаунта потвърди собствеността на `dyrakarmy.eu` чрез предоставения от GitHub TXT challenge.
2. В `https://github.com/biramentv-ux/reverse-en-/settings/pages` избери **Deploy from a branch → gh-pages → /(root)** и запази домейна.
3. В DNS provider насочи A записи за apex към официалните GitHub Pages IP адреси, без да изтриваш email MX/TXT записи.
4. След издаване на сертификата включи **Enforce HTTPS**.
5. От истински desktop, Android и iPhone провери `https://dyrakarmy.eu/`, `/studio/`, офлайн refresh, локален импорт и повторно отваряне.

Публикуване в `gh-pages` **не** активира автоматично самата услуга GitHub Pages. `actions/configure-pages` също не може автоматично да я активира само със стандартен `GITHUB_TOKEN`; официалната му опция `enablement` изисква допълнително разрешен token.

## Definition of Done

100% браузърна функционалност означава изпълнени и документирани сценарии за **всички обещани API и платформи**, преминали истински браузърни, файлoви, аудио и мобилни тестове, плюс продукционен HTTPS хост и регресионни проверки. Докато тези доказателства липсват, статусът остава **IN PROGRESS**, независимо от броя успешни unit тестове.

## Потвърден тестов резултат, 2026-11-29

[GitHub Actions #46204113633](https://github.com/biramentv-ux/reverse-en-/actions/runs/46204113633) завърши **SUCCESS: 13 от 13 реални Chromium браузърни проверки, 0 FAIL, 0 UNVERIFIED**. Това включва истински PCM WAV import с IndexedDB persist, пълен binary archive/restore, четири decoder stems, MediaRecorder WebM/Opus master запис, PWA кеш, офлайн reload и реално възпроизвеждане на локалния аудиофайл. Отчетът е в Actions Artifact **vector-real-chromium-acceptance**. Строгите критерии за Safari, Firefox, физически устройства, ASIO, 60-минутен analog no-dropout и истинско AI/ONNX inference **не са изпълнени от този тест**.

## FX acceptance — реален браузър (2026-11-29)

[GitHub Actions #46205191112](https://github.com/biramentv-ux/reverse-en-/actions/runs/46205191112) завърши **15/15 PASS**. Добавени са два сценария: (1) избор и успешно изграждане на реалния Web Audio/AudioWorklet граф за **31 Deck FX и 9 Mixer FX** в Chromium, с три последователни FX слота и Mixer Amount; (2) сравнение на истински `OfflineAudioContext` рендериран звук със и без обработка за **11 различни ефектни семейства**, като се изисква ненулев RMS ефект и краен сигнал. Само наличие на имена в UI не е критерий за PASS.

Това **не** доказва идентичен Traktor 4 алгоритъм, всички Freeze/Pattern/Flux бутони, всички платформи или нулеви хардуерни dropouts. [Пълната матрица](TRAKTOR_PRO_4_FX_MATRIX_BG.md) съдържа всеки официален ефект и откритите ограничения.

## Global FX Units real Chromium acceptance

В [Run #46206580684](https://github.com/biramentv-ux/reverse-en-/actions/runs/46206580684) **17/17 PASS**: добавени са две реални Chromium проверки на браузърните FX1–4 панели, A–D присвояване, JSON preset и persistence, плюс реални OfflineAudioContext измервания, доказващи че Insert pre-fader, Post-Fader и Internal AUX Send променят истински аудиосигнал. [Пълна спецификация](FOUR_GLOBAL_FX_UNITS_BG.md).
