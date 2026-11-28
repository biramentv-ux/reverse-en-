# Структура на хранилището

```text
reverse-en-/
├── public/                     # ORBIT DJ web интерфейс и DSP модули
├── server.mjs                  # ORBIT локален HTTP сървър
├── desktop/                    # ORBIT Electron интеграция
├── tests/                      # ORBIT, Pages, REA и системни тестове
├── docs/                       # Архитектурни решения и QA отчети
├── tools/                      # Външни Git submodules
│   ├── rea/                    # REA (отделен upstream проект)
│   ├── ILSpy/
│   ├── BAM/
│   ├── GRASSMARLIN/
│   └── emissary/
├── apps/vector-dj/
│   ├── public/                 # VECTOR web UI, Web Audio, MIDI, XML
│   ├── desktop/                # Electron shell и local server
│   ├── native/                 # C++20 ring buffer + offline test backend
│   ├── tests/                  # VECTOR unit и integration тестове
│   ├── scripts/                # Build, Electron QA, recordings, checksums
│   └── docs/                   # VECTOR acceptance и recovery
├── site/                       # DyrakArmySTUDIO landing page
├── scripts/build-pages.mjs     # Генератор за GitHub Pages
├── scripts/check-pages-domain.mjs
├── .github/workflows/         # CI и Pages синхронизация
└── wiki/                       # Поддържани изходни Markdown Wiki страници
```

**Важно:** `main` съдържа основния код; `gh-pages` съдържа публикуваеми статични файлове. Истинската GitHub Wiki използва **трето, отделно Git хранилище**, с адрес `reverse-en-.wiki.git`. Папката `wiki/` е преносим източник на документацията, не автоматично публикувана Wiki.

## Отговорности

| Папка | Собственост |
| --- | --- |
| `public/` | ORBIT, не редактирай за VECTOR промени без нужда |
| `apps/vector-dj/public/` | VECTOR browser реализация |
| `apps/vector-dj/native/` | Ранна C++ основа, не production audio |
| `tools/rea` | Чужд upstream код, запазен като фиксиран submodule |
| `site/` | Продуктова информация, НЕ audio backend |
| `wiki/` | Документация, версии и доказателства |

При промяна на функционалност актуализирай кода, тестовете, съответната Wiki страница и [матрицата на качеството](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/QUALITY_GATES_BG.md).
