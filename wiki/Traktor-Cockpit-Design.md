# 🎛️ Traktor Cockpit: оригинална визуална интеграция по три потребителски референции

**Източници:** трите предоставени в разговора изображения от Traktor Pro 4 / Traktor Play (29.11.2026). Те са **визуални референции**, не лицензирани интерфейсни активи, CSS, код, логотипи, звукови алгоритми или маски на Native Instruments.

## Реален визуален резултат

**STYLE → Traktor-inspired** включва отделна оригинална "Traktor Cockpit" визия, без да пресъздава или променя транспортните/FX аудио графи.

| Елемент от предоставените референции | Реализация в ORBIT/VECTOR |
|---|---|
| Тънка тъмна горна лента | 37 px заглавна лента, компактни записи/MIDI/език/аудио действия |
| Горен ред FX rack | Четири FX unit карти, групирани по две отляво и отдясно, с реални **FX name / ON / Dry-Wet** прокси контроли към първия slot на съществуващите Global FX 1–4 |
| MASTER/SYNC блок в центъра | Избор на истинския \`#sync-master\` дек, четимо **BPM от метаданните на избрания дек**, SYNC ALL и AUTO SYNC прокси бутони към оригиналните \`#sync-all\` и \`#auto-sync\` |
| A/B горни и C/D долни дека | 2×2 grid на широк екран с тесен централен четириканален mixer, запазени реални аудио сигнали |
| Вълнови графики | Две истински Canvas графики на всеки дек, амплитудна палитра cyan/blue/magenta/orange, position marker, grid, cues и user seek |
| Ярък PLAY и син SYNC | Светлозелен PLAY, син SYNC, контрастни Cue/Hot Cue/Loop, видим PFL |
| Централен миксер | Четири отделни EQ/filter секции и вертикални fader/VU, routing към master/crossfader |
| Компактна библиотека | Тъмна подготовка, 30 px редове, активни филтри, любимите, плейлисти, файлове и действително зареждане в A–D |
| Вторият screenshot: STEM DECK | **Само връзка към съществуващия работещ отделен Stem Stage.** НЯМА фалшива 4-канална транспортирана Stem Deck визуализация във всеки дек. |
| Третият screenshot: два дека + библиотека | **LAYOUT → 2-deck focus + decks C/D** или Compact + оригиналният browser; всички четири действителни дека остават налични |

## Професионални контроли и безопасност

- **FX 1–4**: имена и нива се синхронизират със съществуващите \`#global-fx-units .gfu-unit\`. Промяна в горния rack диспечира DOM \`change\` / \`input\` към оригиналния DSP контрол, без дублиран FX engine. LED светва **само** когато ефектът е включен, има име и е маршрутизиран към поне един дек. Натисни FX заглавието, за да отвориш цялата реална routing/parameters секция.
- **MASTER DECK**: изписва оригиналното BPM поле на главния дек, а **не** заявява сертифицирано tempo clock или автоматична Link synchronization.
- **SYNC ALL** и **AUTO SYNC**: натискат оригиналните бутони, с правилно наследяване на disabled/pressed състояние.
- **STEM STAGE**: превърта към отделния истински Web Audio Stem Stage, но не въвежда несъществуващ Traktor Stem Deck transport.
- **PATTERN PLAYER**: превърта към работещия оригинален 4-unit/16-step Pattern Player.
- **ADVANCED CONTROLS / COMPACT DECKS**: визуално скрива/показва допълнителните реални Beatgrid, Nudge, musical key, Memory, FX и други controls; при това не се изтриват DOM елементи и не се променя състоянието на аудиото.
- Допълнителни **Studio / Compact / Touch** и **High Contrast** режими се запазват; български/английски етикети се превключват без презареждане.

Браузърното \`localStorage\` предпочитание \`orbit.traktor.cockpit.v1\` запазва само \`performance\` или \`advanced\`; не се съхранява музикален файл в това поле. Стилът е ограничен до \`body[data-dj-skin="traktor"]\`, без да променя ORBIT, rekordbox или VECTOR Original визуалните режими.

## Специфични ограничения

- Цветната амплитудна палитра не е NI Spectrum/X-Ray frequency-analysis алгоритъм. Стойностите идват от **реалните waveform peaks**, оцветени по височина на амплитудата.
- Няма лицензирани Traktor logos/fonts/icons, FX preset files или NI DSP.
- Няма потвърдени оригинални Stem Deck per-deck transport, CDJ HID, DVS, ASIO, Ableton Link и физически controller QA.
- \`GLOBAL FX\` единиците могат да бъдат настроени и разрешени за конкретен дек чрез съществуващото панелче в миксера. Без assignment няма звук през тях, независимо от цветната LED.
- Конзолата е responsive: 1541×960 и 1440×900 запазват тесния център; под ~1100px миксерът преминава между редовете; под 620px дековете се подреждат вертикално; не се крият Record, MIDI, език или критични функции.

## Файлове

- \`apps/vector-dj/public/traktor-cockpit.css\`: професионален UI дизайн и адаптивни layout-и.
- \`apps/vector-dj/public/traktor-cockpit.js\`: proxy controls, FX state, master tempo, безопасен advanced/compact режим.
- \`apps/vector-dj/public/app.js\`: оцветяване по реалната амплитуда **само** при \`traktor\` skin.
- \`apps/vector-dj/public/i18n-bg.js\` и \`i18n.js\`: BG / EN динамични преводи.
- \`apps/vector-dj/public/service-worker.js\` и \`web-app-shell.json\`: PWA v29 / 115 статични allowlisted ресурса.
- \`apps/vector-dj/tests/traktor-cockpit.test.mjs\`: real control event proxy, deck sync/BPM, storage, визуални contract-и, i18n/PWA.
- \`scripts/browser-acceptance.mjs\`: реален Chromium проверява grid geometry, skin switching, FX presence, advanced toggle и непроменен транспорт.

**Граница на публикуване:** code merge в \`main\` не означава активен Vercel production. Нужни са успешни Windows/Ubuntu/Chromium проверки, отделен READY deployment на точно тествания merge SHA и анонимен HTTPS smoke на \`https://orbit-dj-studio.vercel.app/studio/\`. Vercel може да наложи дневен лимит.

[[Начало|Home]] · [[Studio Pro и BG/EN|Studio-Pro-and-Localization]] · [[Публична бета|Public-Beta-and-Releases]]
