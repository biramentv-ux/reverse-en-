# VECTOR DJ — публична бета: публикуване и проверка

Дата: 29 ноември 2026 г. Източник: https://github.com/biramentv-ux/reverse-en-

Важно: проверен build и зелен CI **не доказват** наличие на публичен HTTPS сайт. Сайтът е live единствено след потвърден deployment, без login, и успешно изпълнени проверки върху публичния URL.

## Архитектура на публикуването

- Стартова страница: site/ се публикува на /
- VECTOR DJ Web App: apps/vector-dj/public/ се публикува на /studio/
- scripts/build-pages.mjs произвежда _site/ със строго допустими статични ресурси.
- Нито потребителската музика, нито backends, инструменти, private keys, Electron или native код се публикуват.
- PWA е със scope /studio/; офлайн файловете са само статични assets, не качени песни.

## GitHub Pages (собствен домейн)

В репото има генериран gh-pages клон и работещ workflow .github/workflows/sync-gh-pages.yml. За да стане публичен:

1. https://github.com/biramentv-ux/reverse-en-/settings/pages
2. Source: Deploy from a branch; Branch: gh-pages; Folder: /(root), Save.
3. След това провери показания реален публичен Pages URL. Предишният статус has_pages=false означава, че сайтът не е бил активиран.
4. Доменът dyrakarmy.eu се включва само след верифициране на собственост, проверка на DNS и сертификат; подробностите са в docs/GITHUB_PAGES_BG.md. Не променяй DNS на вече работещ сайт без проверка.

## Vercel (алтернативен публичен тестов домейн)

Конфигурацията vercel.json използва repository root, Node.js без допълнителни зависимости, buildCommand: node --test tests/pages-build.test.mjs && node scripts/build-pages.mjs, installCommand: празен, outputDirectory: _site.
Свържи публичния GitHub repository main с проекта. Няма нужда от API токени в Git или в браузъра. Използвай временния адрес *.vercel.app, без да засягаш dyrakarmy.eu и DNS.

Ако екипът има защита на deployment-и, на тестерите ще се показва authentication page. Провери, че production site е публичен без акаунт, преди да изпратиш URL. Не премахвай случайно защита на други Vercel проекти.

## Автоматична LIVE проверка (Node.js >=20)

1. node --test tests/pages-build.test.mjs tests/public-release.test.mjs
2. node scripts/build-pages.mjs
3. Vercel: node scripts/check-public-release.mjs https://YOUR-VERCEL-DOMAIN.vercel.app/ --provider=vercel
4. GitHub Pages project URL: node scripts/check-public-release.mjs https://biramentv-ux.github.io/reverse-en-/ --provider=github-pages
5. Custom Pages domain: node scripts/check-public-release.mjs https://YOUR-VERIFIED-DOMAIN/ --provider=github-pages

Проверката изисква публичен HTTPS site origin и тества:
- Реални HTTP 200 на /, /studio/, JS modules, service-worker.js, manifest.webmanifest и web-app-shell.json;
- Неподправен HTML и JavaScript MIME type, PWA offline allowlist версия v21;
- Отговори 403/404 за private code, QA-only files и .env;
- При Vercel HTTP security headers, забрана за camera и разрешение за microphone **само с user consent** се изискват задължително. GitHub Pages не позволява задаване на същите response headers; липсващите са WARN, а не фалшив FAIL. При Pages custom domain избери изрично --provider=github-pages;
- Неуспешна задължителна проверка връща process exit code 1 и не е release success. WARN за GitHub Pages security headers означава реално ограничение на хостинга, а не доказателство за еквивалентна защита.

## Публичен тест от истински браузър

1. Отвори HTTPS без login в Chrome/Edge: начална страница и четири дека A/B/C/D.
2. Пусни вграден demo loop, провери cue/tempo/loops, master/PFL и FX.
3. Импортирай собствен тестов WAV/MP3. Данните трябва да останат локални за този браузър. Изтрий тестовата библиотека, ако е необходимо.
4. Провери офлайн PWA след първо успешно online cache, Master recording и локален backup.
5. Отделно провери iOS Safari и Android, включително липсващи browser APIs; без непотвърдени твърдения за 100% mobile parity.
6. Тествай DVS/physical MIDI **само** с разрешено устройство: няма Serato Noisemap, лицензирани DSP алгоритми или официална хардуерна сертификация.
7. Докладвай грешки в https://github.com/biramentv-ux/reverse-en-/issues/new — не прикачвай private записи, чужди песни или credentials.

Съществуващите GitHub Actions Chromium тестове (30 сценария) проверяват генерираната локална версия. Те **не** заменят публичните TLS/CDN/browser tests.

## Правен и технически статус

Вектор е независимо браузърно приложение. Няма native ASIO/WASAPI, официално Serato/Traktor licensing, реална сертификация на DVS или специален сървър за музика. Данните са в IndexedDB на потребителя и могат да бъдат изтрити от браузъра. Архивирането е отговорност на всеки посетител.

## Автоматичен публичен тест след публикация

GitHub Actions workflow **Public HTTPS smoke — VECTOR DJ** вече се стартира и при актуализация на самия workflow, и след успешно приключване на **Sync DyrakArmy Pages branch**. Той е независим клиент на GitHub runner и проверява анонимно **https://dyrakarmy.eu/** и **https://biramentv-ux.github.io/reverse-en-/**, без токени за достъп до сайта. Поне единият адрес трябва да премине HTTP/PWA/private-path проверките. DNS/TLS диагностиката за custom domain се публикува като отделна информационна проверка и не маскира резултата на реалното приложно съдържание.

Ръчният workflow_dispatch остава наличен за Vercel адрес с избран provider и за бъдещ custom domain. Отчетите за HTTP са доказателство за достъп на GitHub runner; физически iOS/Android, MIDI и аудио хардуер остават отделни приемателни проверки.


## Production Vercel public beta (нов отделен проект)

- Публичен production alias: https://orbit-dj-studio.vercel.app/studio/
- Начална страница: https://orbit-dj-studio.vercel.app/
- Източник на първото публикуване: `main` commit `df3dbda9e73fca7c494d1e91d828b3e8e51c5526`; Vercel deployment `dpl_A6owRy7TmWK92b1RZwWLWrkGN4BY`.
- Vercel build създава `_site/` с изрично одобрени статични файлове. Няма промяна по DNS, собствен домейн или достъп до други приложения.
- Публичният `/studio/` адрес се проверява независимо чрез `scripts/check-public-release.mjs` с `--provider=vercel`: HTTPS, headers, JS/PWA и недостъпност на частните пътища.
- GitHub Pages и `dyrakarmy.eu` остават отделен, незадължителен кандидат до потвърждение на собствеността/хостинга. Не настройвайте DNS автоматично.
- Vercel GitHub integration все още не е установена. Първоначалната версия е публикувана с pin-нат Git commit през Vercel API; не приемайте, че следващите commit-и ще се публикуват автоматично.

