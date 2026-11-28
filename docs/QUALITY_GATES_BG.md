# Качество, функционалност и приемателни проверки

Този регистър описва конкретни проверки. Той **не е обещание за 100% паритет** с Traktor, Rekordbox или Serato.
Проектите в репото са отделни: `ORBIT DJ Studio` в корена и `VECTOR DJ` в `apps/vector-dj/`.

## Автоматични проверки

- `.github/workflows/verify-projects.yml` стартира Node тестовете на ORBIT (Linux) и VECTOR (Linux + Windows).
- VECTOR изпълнява `npm run test:coverage` под Linux и публикува c8 отчет като artifact.
- `apps/vector-dj/tests/server-security.test.mjs` проверява локални ресурси, HEAD, Host header, скрити пътища, traversal опити и escape чрез symlink.
- Локалният нов регресионен тест за сървъра е преминат под Node.js 22. Пълната тестова база на репото не е стартирана локално в тази сесия.
- Първите GitHub Actions изпълнения са със статус FAILURE, а инструментът за логове не върна детайли. Причината още е непотвърдена.

## Функционална матрица

| Област | Реализация и доказателства от съществуващия проект | Какво остава за приемане |
| --- | --- | --- |
| 4 дека, транспорт, mixer/EQ/FX | Синтетични/Node проверки | Дълга сесия с реална музика; dropout/latency измервания |
| MIDI/контролери | Mapping и синтетичен MIDI вход | Физически устройства; jog/scratch, reconnect и LED feedback |
| Rekordbox XML/library | Import/export и Node тестове | Round-trip с истински Rekordbox, файлове, backup/restore |
| Beatgrid/sync | Частично динамична мрежа и еднократен sync | Непрекъснат sync, tempo boundaries, keylock+loop |
| Keylock, stems, DVS | Keylock е експериментален, stems/DVS липсват | Качество, натоварване и хардуерна проверка |
| Master/cue audio | Web Audio и софтуерно разделени изходи | Native ASIO/еквивалентен бекенд и измерен drift |
| Desktop/release | Electron/portable build | Инсталатор, чист Windows, обновяване, подписване |
| Reverse engineering | REA е добавен като pinned Git submodule | Checkout, настройване с AI агент, реална Ghidra/REA проверка |

## Критерий за 100% покритие

Отбелязвай **пълно функционално покритие** само когато конкретната предварително фиксирана матрица от функции е реализирана, тествана на целеви ОС и устройства и за критичните подсистеми има независими приемателни резултати.
**100% code coverage** е друга метрика: изпълнените редове и клонове в тестовете. Тя не замества функционалното приемане.

Тестове с mock AudioContext и симулирани MIDI събития не доказват физическа аудио латентност и сценична стабилност. Анализ на чужд бинарен софтуер се прави само с разрешени цели и при спазване на лицензи.


## Iteration: 2026-11-28 (additional code committed)

- VECTOR now includes `public/session-recovery.js`, an opt-in, paused recovery snapshot mechanism for the four deck positions and mixer controls with a backup slot; see `apps/vector-dj/docs/SESSION_RECOVERY.md`. Isolated Node unit tests: **4/4 PASS**; a new app/UI integration test exists but has **not been run in a verified full-workspace environment**.
- Browser/Electron reported base and output latency can be inspected in VECTOR's Audio settings. Isolated diagnostics unit tests: **3/3 PASS**. These values are reported by the audio context and are not physical round-trip or ASIO measurements.
- The REA/Ghidra preflight command `node scripts/rea-preflight.mjs` checks source revision, supported Node version and Ghidra installation. Isolated tests: **2/2 PASS**. REA/Ghidra MCP operational verification is still outstanding.
- GitHub Actions jobs still fail before acquiring a runner or emitting test-step logs; comprehensive CI, Windows installer acceptance and physical controller/audio acceptance are **not verified**. The root and VECTOR runtime can be tested on an available Windows machine.

## Потвърден GitHub Actions резултат — 2026-11-29

След корекциите в локалния HTTP сървър, tempo UI и canonical path проверката, [workflow #46200257970](https://github.com/biramentv-ux/reverse-en-/actions/runs/46200257970) завърши **SUCCESS** за ORBIT/Linux, VECTOR/Linux и VECTOR/Windows. `npm run test:coverage` генерира и публикува реален отчет с **87,16% statements/lines**, **88,49% branches** и **87,05% functions** за VECTOR. Строгата проверка `npm run coverage:check` остава с изискване **100% per-file** и не се представя като премината. Пълният CI не означава 100% реална функционалност и не замества тест на iOS/Android/хардуер.

Автоматичният `gh-pages` sync вече е успешен. GitHub API все още отчита `has_pages=false`: трябва независимо да се активира Pages source `gh-pages/(root)` и да се проверят custom domain, DNS и HTTPS. По-ранните бележки за runner без изпълнени стъпки са исторически и вече не описват последния CI статус.
