# Уеб приложение, PWA и Android/iPhone

Проектът `reverse-en-` поддържа браузърна версия на VECTOR DJ с **PWA/offline основа**. Провереният публичен бета адрес е **https://orbit-dj-studio.vercel.app/studio/**. Домейнът `dyrakarmy.eu` е отделен и изисква проверени DNS, HTTPS и GitHub Pages настройки. Източникът в `main` вече съдържа **v28**, но публикуването ѝ във Vercel още не е потвърдено. Виж [Публична бета и версии](Public-Beta-and-Releases.md).

## Какво е добавено

- Публикувани PWA manifest, PNG 192/512, Service Worker и ръчна инсталация чрез Chrome/Edge или Safari Add to Home Screen.
- Офлайн cache на 113 изрично разрешени статични app файла в source PWA v28; **никакво кеширане на музика/външни API/QA ресурси** от Service Worker.
- Информация за използвана браузърна памет, по желание `navigator.storage.persist()`, и проверка на API поддръжката.
- Локален HTTPS/localhost режим; файловете от библиотеката остават в локалния IndexedDB профил и не се синхронизират между устройства.

## Какво не означава това

**Няма native Android APK или iOS IPA.** PWA е инсталирано уеб приложение. Web MIDI, Audio output selection, DVS, ASIO, stems, background audio и записът може да са ограничени от самия браузър. Няма доказано 100% покритие на тези функции, дори PWA да се инсталира успешно.

## Проверка

От корена изпълни `node --test tests/web-pwa.test.mjs`, `node scripts/build-pages.mjs` и `node --test tests/pages-build.test.mjs`. След това изпитай инсталиране, reload, offline, import, record и sleep/wake на истинско устройство.

**Пълната техническа матрица:** [WEB_APP_ACCEPTANCE_BG.md](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/WEB_APP_ACCEPTANCE_BG.md). [GitHub Pages](GitHub-Pages-and-Domain.md) · [Качество](Testing-and-QA.md).

## Функционална уеб итерация (2026-11-29)

Вече са добавени **Complete library backup** (.vectorbackup с оригиналните аудиофайлове и SHA-256), **SYNC ALL**, **Manual stem stage** с четири предварително разделени файла, **60 MIN → FILE** чрез File System Access API и **Run device self-test** с локален JSON отчет. Всичко се изпълнява в браузъра, без качване на музика. **AI source separation, физически 60-минутен тест и реално iPhone/Android приемане още не са потвърдени.** Подробности: [технически отчет](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/WEB_IMPLEMENTATION_2026-11-29_BG.md).

## ONNX AI stems и адаптивно подравняване

Вече има реален ONNX Runtime browser pipeline, който приема **оригинален аудиофайл до 120 s** и избран от потребителя съвместим 4-stem HTDemucs model, без качване на аудио. Сегментите се обединяват с overlap-add, а stems се подават към master миксера и се изнасят като WAV. Моделните тежести не са включени; **реално GPU inference и quality SDR не са изпитани**.

**AUTO SYNC** следи фазата на четири дека и прави корекции след промени на tempo, seek или loop. Може да се чуе преместване; seamless sync не е гарантиран. **60-min qa:soak** изпълнява реалния Electron playback и измерва цифрови аудиокадри, но на физическа машина още не е извършен.

[Подробна документация](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/AI_STEMS_SYNC_SOAK_BG.md).

## Реално потвърден Chromium acceptance

[GitHub Actions #46204113633](https://github.com/biramentv-ux/reverse-en-/actions/runs/46204113633): **13/13 PASS** за истински четиридеков browser startup, WAV импорт и IndexedDB, audio backup/restore, четири stems, master WebM/Opus запис, PWA offline и възпроизвеждане на локалната песен след офлайн рестарт, плюс мобилен viewport 390 px. **Няма физически iPhone/Android/Safari или hardware ASIO/MIDI приемане.** Виж [пълната матрица](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/WEB_BROWSER_ACCEPTANCE_BG.md).
