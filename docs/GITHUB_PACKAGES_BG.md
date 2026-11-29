# GitHub Packages (GHCR): VECTOR DJ Web / PWA

Repository: https://github.com/biramentv-ux/reverse-en-
Packages tab: https://github.com/biramentv-ux/reverse-en-/packages

## Какво се публикува

Workflow `.github/workflows/publish-ghcr-web.yml` пакетира **генерирания статичен VECTOR DJ Web/PWA сайт** като OCI/Docker image, а не Electron инсталатор, платен DJ софтуер или лицензирани външни DSP компоненти. В image-а има само позволените файлове, произведени от `scripts/build-pages.mjs`: начална страница в `/` и приложението в `/studio/`.

- Пакет: `ghcr.io/biramentv-ux/orbit-dj-web`
- Таг `:edge` = последен успешен publish от `main` (подвижен).
- Таг `:sha-<40-символен-git-sha>` = конкретен source commit; при production използвай изричния image **digest**, а не изменяем таг.
- Архитектури: `linux/amd64`, `linux/arm64`.
- Приложение в контейнера: HTTP порт `8080`, `/` и `/studio/`.
- Не се добавят потребителска музика, AI модели, локални тайни, Ghidra/REA или desktop native API.

## Публикуване и проверка

1. PR пуска контейнерен build, tests и реален HTTP smoke, **без да публикува пакет**.
2. При промяна в `main` на статичния сайт, Dockerfile или workflow (или при ръчно `workflow_dispatch` на `main`) същата проверка минава първа; само при успех последва publish към GHCR чрез `GITHUB_TOKEN` с `packages: write`.
3. След успешен run отвори Packages tab и провери появата на image, `edge`/SHA tag, digest, source repository и version metadata. Провери публичната видимост: **пакетът може да е private дори при public repository**. Ако целта е публичен pull, package owner трябва да смени visibility на Public в настройките на новия package и при нужда да разреши Actions достъп.
4. Няма автоматично редактиране на DNS, Vercel/GitHub Pages или други проекти. GitHub Packages е **registry, не сайт-хостинг**; за достъпен публичен URL е нужен отделно разгърнат контейнер.

## Локално стартиране

```bash
docker pull ghcr.io/biramentv-ux/orbit-dj-web:edge
docker run --rm --name vector-dj-web -p 127.0.0.1:8080:8080 ghcr.io/biramentv-ux/orbit-dj-web:edge
```

После отвори `http://127.0.0.1:8080/studio/`. При private package е необходим `docker login ghcr.io` с разрешено GitHub удостоверяване. За deploy предпочитай pin-натия `@sha256:...` от действително публикуваната версия.

**Важно за PWA:** Service Worker, микрофон и някои browser APIs изискват secure context. `localhost` е доверен контекст за локално разработване; за публично ползване осигури HTTPS пред контейнера. Публикуван Docker image сам по себе си не доказва реални ASIO, HID/MIDI/DVS устройства, професионално аудио качество или проверени iOS/Android устройства.

## Release vs Packages

- **Releases:** ZIP и Windows portable/installer артефакти, според текущия release pipeline.
- **Packages:** versioned OCI container на самостоятелния статичен Web/PWA вариант.

Документация за отделната публична HTTPS бета: `docs/PUBLIC_BETA_DEPLOY_BG.md`.
