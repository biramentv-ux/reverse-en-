# DyrakArmySTUDIO / ORBIT / VECTOR — Wiki

**Официална документация на проекта** [biramentv-ux/reverse-en-](https://github.com/biramentv-ux/reverse-en-). Език: български. Проектът е **в активна разработка**, не е сертифициран професионален заместител на Traktor, Rekordbox или Serato.

## 🚀 Текущо състояние · 29 ноември 2026 г.

**[Отвори публичната бета на ORBIT/VECTOR DJ Studio](https://orbit-dj-studio.vercel.app/studio/)** · [Изходен код](https://github.com/biramentv-ux/reverse-en-) · [Докладвай проблем](https://github.com/biramentv-ux/reverse-en-/issues/new)

Уеб бета версията е достъпна чрез **Vercel**. Българският езиков пакет **v27** е публикуван и проверен публично; професионалният дизайн **v28** вече е слят в `main`, но **публичното му публикуване още не е потвърдено** поради дневен Vercel deployment лимит. Истинският статус на онлайн версията се потвърждава от последния `READY` production deployment и независим HTTPS тест, а не само от merge към `main`.

**Нови ръководства:**
- [🎛️ Studio Pro дизайн и български език](Studio-Pro-and-Localization.md): Deck A–D, mixer, waveforms, Studio / Compact / Touch и High Contrast, превключване BG ↔ EN.
- [🎚️ Rekordbox-подобни функции](Rekordbox-Workflows.md): локални EXPORT, EDIT, VIDEO и LIGHTING инструменти и точните им ограничения.
- [🌐 Публична бета и release статус](Public-Beta-and-Releases.md): проверени версии, PWA, Vercel и критерии за публикация.

## Какво представлява

Това хранилище съдържа две отделни, свързани направления:

| Компонент | Къде се намира | Състояние |
| --- | --- | --- |
| **ORBIT DJ Studio** | Коренът на репото, `public/`, `server.mjs` | Самостоятелно local-first DJ приложение, версия `0.9.0` според `package.json` |
| **VECTOR DJ Studio** | `apps/vector-dj/` | Отделно приложение с Rekordbox XML обмен, браузърен/експериментален Electron вариант, версия `0.1.0` |
| **DyrakArmySTUDIO сайт** | `site/` и клон `gh-pages` | Статичен сайт за `dyrakarmy.eu`; DNS, Pages активация и HTTPS се проверяват отделно |
| **REA / Ghidra** | `tools/rea` и `docs/REA_INTEGRATION.md` | REA е Git submodule; пълна AI/Ghidra интеграция не е потвърдена |
| **Native audio foundation** | `apps/vector-dj/native/` | C++20 тестова основа; не е свързана с реален WASAPI/ASIO драйвер |

## Започни оттук

- [Бързо стартиране](Quick-Start.md)
- [Структура на проекта](Project-Structure.md)
- [Архитектура](Architecture.md)
- [Четири дека и миксер](Four-Decks-and-Mixer.md)
- [Beatgrid и синхронизация](Beatgrid-and-Sync.md)
- [Библиотека и Rekordbox XML](Library-and-Rekordbox.md)
- [Аудио, латентност и устройства](Audio-and-Latency.md)
- [MIDI и хардуер](MIDI-and-Hardware.md)
- [Възстановяване на сесии](Session-Recovery.md)
- [REA и Ghidra](REA-and-Ghidra.md)
- [Тестове и приемане](Testing-and-QA.md)
- [Windows и версии](Windows-Releases.md)
- [Уеб приложение / Android / iOS](Web-App-and-Mobile.md)
- [GitHub Pages и домейн](GitHub-Pages-and-Domain.md)
- [Пътна карта](Roadmap.md)
- [Често срещани проблеми](Troubleshooting.md)
- [Принос към проекта](Contributing.md)

## Важни принципи

1. **Реализирано ≠ проверено на истински хардуер.** AudioContext тестове не измерват ASIO round-trip latency.
2. **100% code coverage ≠ 100% функционалност.** Професионалната готовност изисква отделни acceptance тестове.
3. **Библиотеката е локална.** Браузърните данни са специфични за origin/профил; не разчитай на тях като единствен backup.
4. **Лицензи и права.** Анализирай само софтуер с необходимите разрешения; не публикувай защитен чужд код или модели без право на разпространение.

**Източници на актуалния статус:** [quality gates](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/QUALITY_GATES_BG.md) · [VECTOR acceptance](https://github.com/biramentv-ux/reverse-en-/blob/main/apps/vector-dj/docs/PRO_ACCEPTANCE_GATES_BG.md) · [задачи](https://github.com/biramentv-ux/reverse-en-/issues/1).

- [Traktor Pro 4 — Deck FX, Mixer FX и MIDI управление](Traktor-Pro-4-FX.md)

- [Четири глобални FX Units — маршрутизиране](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/FOUR_GLOBAL_FX_UNITS_BG.md)
