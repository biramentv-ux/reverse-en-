# VECTOR DJ — уеб приложение, PWA и приемане на Android/iOS

**Статус: активна разработка.** Тази матрица дефинира пълна функционалност за **уеб версията**. Не е идентична с native Windows приложение и не обещава ASIO, HID или DVS, когато браузърът не предоставя необходимите API.

## Какво е добавено

- `apps/vector-dj/public/manifest.webmanifest` — инсталируема web app идентичност и два PNG icon размера (192×192 и 512×512).
- `apps/vector-dj/public/service-worker.js` — отделен cache за строго разрешени **45 статични файла** на приложението, със забрана за прихващане на потребителски аудиофайлове, QA страници и външни ресурси.
- `apps/vector-dj/public/web-app-shell.json` — декларация на кешираните ресурси, проверявана при build и в Service Worker.
- `apps/vector-dj/public/web-pwa.js` — регистрация на Service Worker, поддръжка на `beforeinstallprompt` когато е налична, изрична заявка за устойчиво съхранение чрез `StorageManager.persist()`, отчет на браузърните API.
- `scripts/build-pages.mjs` и локален `apps/vector-dj/server.mjs` — публикуване и обслужване на PWA manifest, иконите, JSON и JS с правилни MIME типове.
- `tests/web-pwa.test.mjs` — проверка на manifest, кешираните ресурси, офлайн обслужването и изолацията на музикалните файлове; `tests/pages-build.test.mjs` — проверки за публикацията в GitHub Pages.

**Прегледан код:** Service Worker е проверен в JavaScript симулация: 45/45 cacheable assets, offline index/app.js и липса на прихващане на audio/QA/external requests. Това **не доказва** install/offline работа в истински Chrome, Safari или Android. Пълният Node test runner в GitHub Actions още е блокиран преди runner.

## Инсталация и офлайн използване

1. Стартирай онлайн страницата `https://dyrakarmy.eu/studio/` **след реалното активиране на GitHub Pages и DNS**. До тогава това е планираният URL, не потвърден live адрес.
2. Отвори `WEB APP · OFFLINE / INSTALL`. В поддържащ браузър може да се появи **Install VECTOR DJ**.
3. На iPhone/iPad използвай Safari **Share → Add to Home Screen**. Няма native IPA в тази итерация.
4. Използвай **Check browser support** за списък на наличните Web Audio, MediaRecorder, IndexedDB, MIDI, audio output и offline API. Наличието на API **не доказва**, че конкретният кодек/контролер работи.
5. Избери **Protect local library storage** само при желание. Браузърът може да откаже persistent storage. Запазвай свои резервни копия на аудиофайловете и важните метаданни.
6. За офлайн режим е необходимо **първо успешно онлайн кеширане** на приложението. Service Worker не изтегля потребителска музика. Песните, които вече са в IndexedDB на същия origin/профил, могат да се ползват според ограниченията на браузъра.

**Няма облачна синхронизация на библиотеката**: `localhost`, Electron, `dyrakarmy.eu`, Safari и Chrome държат различни локални данни.

## Матрица за 100% уеб приемане

| Критерий | Какво трябва да бъде доказано | Текущо състояние |
| --- | --- | --- |
| Четири дека и миксер | Реални WAV/MP3/FLAC/AIFF на настолен браузър, стабилен 60-минутен сет и запис | Софтуерен двигател и QA runner; реалният дълъг тест не е потвърден |
| PWA инсталиране | Инсталиране/старт/обновяване на Chrome Desktop, Edge, Chrome Android и Safari iOS A2HS | Manifest, Service Worker, икони и UI са добавени; физическо приемане не е потвърдено |
| Офлайн приложение | След първоначално кеширане: старт, UI, вече налични локални песни, sound output; update без загуба на данни | Симулация PASS; истински браузър/устройство NOT VERIFIED |
| Файлова библиотека | Import, persist, export, cleanup, quota warning, storage eviction, migration | Частично реализирано; end-to-end backup/restore NOT VERIFIED |
| Rekordbox XML | Реален XML round-trip с cue/loops/grid и аудиофайлове | Синтетични тестове; реално round-trip NOT VERIFIED |
| Beatgrid/sync | Непрекъснат sync през seek, keylock, loop, tempo changes | Частично; NOT VERIFIED |
| Audio output/record | Master/Cue browser-supported routing, MediaRecorder, 60 min playback, dropout logging | Браузърна реализация; реално хардуерно приемане NOT VERIFIED |
| MIDI/HID | Поддържани физически устройства и reconnect в браузъри с подходящ API | Generic MIDI основа; хардуерно приемане NOT VERIFIED |
| Stems | ONNX Runtime Web с user-supplied compatible 4-stem model и WAV export | Код има; реален модел/quality tests NOT VERIFIED |
| Мобилно управление | 44px targets, orientation, touch seek/cue, iOS AudioContext resume, background/foreground recovery | Реалните iPhone/Android тестове предстоят |
| Достъпност | Keyboard, focus, labels, tab order, high contrast, WCAG 2.2 AA audit | Частична основа; пълен одит NOT VERIFIED |
| Хостинг и сигурност | DNS, TLS, GitHub Pages, CSP, no secrets/client-side privacy | `gh-pages` branch и PWA assets качени, DNS/HTTPS NOT VERIFIED |
| Browser test automation | Node + истински Chromium/WebKit/Firefox smoke tests, измерено coverage | Node тестове са добавени; пълният CI все още не работи |

## Реалистични платформи

| Платформа | Целева форма | Ограничения |
| --- | --- | --- |
| Windows 11 + Chrome/Edge | Пълноценно уеб DJ приложение | Няма ASIO директно от GitHub Pages; Web MIDI/audio outputs зависят от API и permissions |
| Android + Chrome | Инсталируема PWA | Touch UI и аудио маршрути зависят от устройства и браузър; не обещава desktop feature parity |
| iPhone/iPad + Safari | Add to Home Screen web app | Web MIDI и избор на независим audio output може да липсват; background audio/storage policies налагат ограничения |
| Firefox desktop | Уеб приложение без гарантирана native install UX | Web MIDI/Output support варират; проверка на API |

**Професионален принцип:** 100% означава покриване на ясната уеб спецификация и отделен PASS на всяка таргетирана платформа. Поддръжка за native ASIO, DVS и целеви драйвери принадлежи на отделната desktop roadmap и не се обявява като web feature.

## Команди за разработчик

```powershell
# От корена на reverse-en-
node --test tests/web-pwa.test.mjs
node --test tests/pages-build.test.mjs
node scripts/build-pages.mjs

# Във VECTOR
cd apps/vector-dj
npm.cmd test
```

Готовият site bundle е в `_site/studio/`. Проверявай `manifest.webmanifest`, 192/512 PNG, Service Worker под правилния scope и всички 45 JS/CSS/assets. След локална проверка кодът се синхронизира към `gh-pages`; това не включва автоматично GitHub Pages в настройките на репото.

Оставащата работа се следи в [Issue #1](https://github.com/biramentv-ux/reverse-en-/issues/1), а DNS/Pages активирането в [Issue #2](https://github.com/biramentv-ux/reverse-en-/issues/2).

## Потвърден GitHub Actions резултат — 2026-11-29

След корекциите в локалния HTTP сървър, tempo UI и canonical path проверката, [workflow #46200257970](https://github.com/biramentv-ux/reverse-en-/actions/runs/46200257970) завърши **SUCCESS** за ORBIT/Linux, VECTOR/Linux и VECTOR/Windows. `npm run test:coverage` генерира и публикува реален отчет с **87,16% statements/lines**, **88,49% branches** и **87,05% functions** за VECTOR. Строгата проверка `npm run coverage:check` остава с изискване **100% per-file** и не се представя като премината. Пълният CI не означава 100% реална функционалност и не замества тест на iOS/Android/хардуер.

Автоматичният `gh-pages` sync вече е успешен. GitHub API все още отчита `has_pages=false`: трябва независимо да се активира Pages source `gh-pages/(root)` и да се проверят custom domain, DNS и HTTPS. По-ранните бележки за runner без изпълнени стъпки са исторически и вече не описват последния CI статус.

## ONNX AI, adaptive sync и soak acceptance

Добавени са browser inference pipeline за **съвместим локално избран 4-stem ONNX** (без включени моделни тежести), опционален **AUTO SYNC** за възстановяване след транспортни промени и **qa:soak** с AudioWorklet callback continuity checks. Пълните условия, лицензните изисквания и командите за действителен едночасов тест са в [AI_STEMS_SYNC_SOAK_BG.md](AI_STEMS_SYNC_SOAK_BG.md). **Не са доказани real-model inference, физически 60 min dropout-free playback или безшевен phase lock.**
