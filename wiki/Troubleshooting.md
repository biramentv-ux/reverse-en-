# Отстраняване на проблеми

## Приложението не се отваря

- Провери версията на Node.js: `node --version`; за DJ приложението трябва **20+**.
- Стартирай ORBIT от корена с `npm.cmd start`, VECTOR от `apps/vector-dj` с `npm.cmd start`.
- Проверявай точния локален адрес: ORBIT `127.0.0.1:4317`, VECTOR `127.0.0.1:4318`. Electron използва различни origins/профили.
- Ако портът е зает, спри стария процес или използвай `PORT` според сървърната конфигурация.

## Няма звук

- Провери дали AudioContext е активен и е имало потребителски gesture за стартиране.
- Провери Master, crossfader, канален volume, routing LEFT/RIGHT/THRU и mute.
- В аудио настройките провери дали PFL е насочен към очакваните слушалки/split-cable.
- `Check audio engine` показва браузърно отчетени стойности, не истинска ASIO latency.

## Файлът не се декодира

Кодеците зависят от браузъра, Electron и поддръжката на операционната система. Провери с WAV/MP3 и собствен файл, който се възпроизвежда другаде. Невалиден FLAC/AIFF не е непременно бъг в миксера. Сравни `ffprobe` резултата и размерите.

## Липсва библиотеката или възстановяването

`localhost:4317`, `localhost:4318`, Electron и `dyrakarmy.eu` **не споделят автоматично IndexedDB**. Изчистване на browser storage може да изтрие локалната библиотека. Session recovery не връща липсващи аудиофайлове.

## REA не стартира

```powershell
git submodule update --init -- tools/rea
node scripts/rea-preflight.mjs --json
```

Проверявай Node версията от upstream REA и `GHIDRA_INSTALL_DIR`. Успешен preflight не гарантира MCP връзка.

## GitHub Pages не работи

Провери Pages source (`gh-pages`, root), TXT верификация, A/CNAME записи, HTTPS сертификат и `node scripts/check-pages-domain.mjs`. Ако репото е **private** и Pages/Wiki са изключени, може да е необходим подходящ GitHub план или друга схема за публикуване. Не прави репото публично без изрично решение.

## GitHub Actions: failure преди runner

Ако job има `runner_id: 0` и няма steps, проблемът е **преди изпълнение на тестовия код**. Прегледай warning в Actions UI, Settings → Actions → General, Billing/Usage и GitHub Status. Кодът не бива да се маркира като провален тест, докато не са налични истински job логове.
