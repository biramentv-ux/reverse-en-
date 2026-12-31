# Липси спрямо Traktor Pro 4 и rekordbox 7 (27.12.2026)

Източници: [Traktor Pro 4 manual](https://docs.native-instruments.com/pdf-guides/traktor/Traktor-Pro-4-Manual-English-170724.pdf) и [rekordbox 7.2.8 manual](https://cdn.rekordbox.com/files/20251202174516/rekordbox7.2.8_manual_EN.pdf).
Прегледани са съдържанията и основните списъци с функции, не всяка страница. Наличието в кода е проверено с търсене, не с пълен одит.

## Добавено сега
| Функция | Източник |
|---|---|
| Instant Double | и двата |
| Sync на половин/двойно темпо (по избор) | rekordbox SYNC RATE |
| Memory Cue → Hot Cue | rekordbox |
| Analysis Lock | и двата |
| Метроном по beatgrid (TICK) | Traktor |
| Active Censor (заглушава записани участъци) | rekordbox |

## Добавено във втората партида
| Функция | Бележка |
|---|---|
| History по дати | пази се в браузъра, експорт на tracklist |
| Preparation list | |
| Zoom на детайлната waveform (2–32 s) | |
| Capture към sampler | loop или 4 beat-а |
| Merge FX | нарастващ шум и beat roll, после DROP |
| Remix Grid: 4 страници по 16 клетки, capture от дек, филтър на слот | собствен формат, не чете NI Remix Sets |

## Добавено в третата партида
| Функция | Бележка |
|---|---|
| Преоткриване на липсващи файлове | по име на файла или заглавие; проверка на продължителността до 2 s |
| Hot Cue Bank Lists | 8 слота в списък, cue или loop от различни тракове; влиза в пълния backup, заедно с History и Preparation |
| Редакция на заглавие, изпълнител и cover art | чете ID3, FLAC и MP4 обложки; сваля копие с таговете за MP3, FLAC и M4A |
| Цветове на hot cue в rekordbox XML | export и import; NML остава без цветове |

## Одит по целите manual-и (28.12)
Прочетени са Traktor Pro 4 и rekordbox 7.2.8 чрез машинен преразказ; проверката в кода е с търсене, без пускане на приложението.

| № | Липсва или е частично | Обем |
|---|---|---|
| 1 ✅ | Изтриване на тракове от колекцията | S–M |
| 2 ✅ | Drag-and-drop и импорт на папка | M |
| 3 ✅ | Групов анализ (BPM, grid, key) | M |
| 4 ✅ | Сортиране по всички колони | S |
| 5 ✅ | EQ kill бутони | S |
| 6 ✅ | Криви на crossfader и фейдъри | S |
| 7 ✅ | Grid BPM ×2/÷2 и undo | S–M |
| 8 ✅ | Повече loop размери и мърдане на IN/OUT | S |
| 9 ✅ | Избираем beat jump | S |
| 10 ✅ | Имена на hot cue | S–M |
| 11 ✅ | Папки с playlists | M |
| 12 ✅ | Експорт на playlist като M3U8/TXT | S |
| 13 | Маркиране на изсвирени и брояч | S |
| 14 | Избор на нотация на тоналността | S |
| 15 | Smart playlist по My Tag, цвят и дата | S–M |
| 16 | Sampler банки и ниво на pad | M |
| 17 | Sampler sequencer | M |
| 18 | Pad FX банка | M |
| 19 | Drum Swap / Capture (да се свери с groove-circuit.js) | L |
| 20 | Recording: split, старт по сигнал, WAV | M |
| 21 | Отчет за проверка на колекцията | S–M |
| 22 | Конфигурируеми колони и преки пътища | M |
| 23 | Преназначаване на клавиши и MIDI Shift | M–L |
| 24 | Свои критерии за Related Tracks | M |
| 25 | Tempo обхват до 100% | S |

### Направено: 1–6
- ✕ на ред трие записа след потвърждение (и от crates, Preparation, cue bank списъците). Файлът на диска остава; демо траковете и тракове, заредени на дек, не се трият.
- `+ Folder` и пускане на файлове/папки върху прозореца.
- `ANALYZE LIST`: BPM и key на показаните тракове, със `STOP`. Заключен grid не се пипа. Офсетът на първия beat **не** се изчислява.
- Сортиране по Title, Genre, Album, Rating, BPM, Time: нагоре → надолу → изключено.
- `KILL` за High/Mid/Low на четирите канала (-60 dB; силно рязане, не пълна изолация).
- Crossfader: Smooth / Linear / Scratch cut. Channel фейдъри: Linear / Smooth / Sharp.

### Направено: 7–9
- `BPM ÷2`, `BPM ×2`, `UNDO GRID` (до 20 стъпки на трак, до презареждане на страницата). Спазват `ANALYSIS LOCK`. При flex grid ×2/÷2 важи за текущата секция.
- Loop 1/32, 1/16 и 128 beat; `IN ◀▶` и `OUT ◀▶` местят краищата с 1/32 beat (10 ms без BPM).
- Beat jump с избираем размер от 1/2 до 64 beat, пази се за всеки дек. Старите ±4 и ±16 остават за MIDI и телефона.

### Направено: 10–12
- Имена на hot cue (до 40 знака) в поле `NAME` на HOT CUE таба; виждат се на pad-а и минават през rekordbox XML и NML import/export.
- Папки: поле `FOLDER` в диалога на crate, дърво в страничната лента, вложени папки в XML/NML експорта. Празна папка не съществува.
- `Export M3U8` / `Export TXT` за отворения crate. Пътищата идват от импортираната библиотека; за локално добавени файлове е само името на файла.

## Невъзможни само с браузър
Ableton Link, Pro DJ Link, официален Pioneer USB export, излъчване към Icecast (иска сървър), Beatport/Beatsource/стрийминг (партньорски достъп), DMX светлини, фабрична HID поддръжка.
