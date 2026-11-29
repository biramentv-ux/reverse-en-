# VECTOR DJ × rekordbox 7: официална сравнителна матрица (29.11.2026)

## Източници и граници

Реализацията е самостоятелна и вдъхновена от потребителския интерфейс на rekordbox. Не използваме код, изображения, логотипи, шрифтове или частни хардуерни протоколи на AlphaTheta. Няма твърдение за официална съвместимост.

Основни източници:
- [Официално ръководство rekordbox 7.2.18 (266 стр.)](https://cdn.rekordbox.com/files/20260807093645/rekordbox7.2.18_manual_EN.pdf): Collection, стр. 7–61; EXPORT, стр. 62–125; PERFORMANCE, стр. 126–227.
- [rekordbox 7 Overview](https://rekordbox.com/en/feature/overview/): пет официални оформления, Dual Player, Intelligent Cue Creation, промени във визията.
- [Официални специализирани ръководства](https://rekordbox.com/en/download/): DVS, MIDI, LIGHTING, USB Export, PRO DJ LINK, Cloud, Video, EDIT.
- [Планове и ограничения](https://rekordbox.com/en/plan/): не всяка функция е достъпна на всеки план или контролер.

Към 29.11.2026 г. сайтът показва версия 7.2.20 от 19.11.2026 г., а свързаното ръководство е за 7.2.18.

## Добавено в този клон

- Три запазващи се визуални профила: VECTOR Original, Traktor-inspired, rekordbox-inspired 7.
- Пет CSS подредби: четири дека, фокус върху два (C и D остават достъпни), вертикално, библиотека отпред, компактно.
- Performance и Library preparation работни изгледи. Library preparation **не е официалният EXPORT** и **не подготвя Pioneer USB база**.
- По-плътен тъмен интерфейс с основни сини акценти, по-компактни waveform/deck панели, 16 Hot Cues, изобразявани като A–P.
- Реални допълнителни филтри за BPM от/до, музикален ключ и наличие на заредим аудиофайл; работят върху показаните редове и се обновяват при промяна на библиотеката.
- Валидирани предпочитания в localStorage; без промяна на аудио графа, state на дековете, файловете или MIDI мапингите.
- Новите JS/CSS файлове са включени в строго проверявания PWA offline shell; cache версия v12.

## Матрица на функциите

„Съществуващ код“ не е равнозначно на потвърдена работа с физически контролер.

| Функция по официалната документация | VECTOR DJ | Остава |
|---|---|---|
| 4 Performance дека | Съществуващ код | реални аудио устройства, продължителен тест |
| 5 екрани / оформлениe | Нови 5 вдъхновени, не идентични подредби | зрителна регресия с еталон |
| Performance mode | Съществуващ код + нов изглед | hardware-unlock семантика |
| EXPORT mode | Частично: подготовка и XML | Pioneer USB/OneLibrary export и PRO DJ LINK |
| Collection / колонен браузър | Частично | редактиране/пренареждане на всички колони |
| BPM/KEY филтри | Нов код | мащабируем DB филтър |
| Playlists / папки | Crates и XML съществуват | Smart/Collaborative Playlists |
| XML import/export | Съществуващ код | изисква връзка към локалните аудиофайлове |
| Hot Cue A–P | Съществуващи 16 pad слота и нови букви | hardware banks / цветове |
| Memory Cue / Loop | Съществуващ код | edge-case тестове |
| Beat Jump / Beat Loop | Съществуващ код | реалновремеви тестове |
| Beat Sync / Key Sync | Частично | идентичност на алгоритми не е потвърдена |
| Dynamic beatgrid / key analysis | Частично/експериментално | accuracy test с реална музика |
| Beat FX / Sound Color FX / Pad FX | Частично: собствен FX и Traktor FX | отделно съответствие на rekordbox FX |
| Sampler / Sequencer / Slicer | Частично: sampler | останалите режими |
| STEMS | Частично: 4 входни stems, опционален ONNX | модел, качество, latency |
| Recording | Съществуващ Web Audio/браузърен запис | hardware capture/WAV QA |
| MIDI Learn | Съществуващ код | физически Pioneer/AlphaTheta контролери |
| DVS | Липсва | timecode, калибрация, phono/ASIO |
| USB Export / PRO DJ LINK | Липсват | протоколи и физически тестове |
| Стрийминг и CloudDirectPlay | Липсват | официални API, права и лицензи |
| Intelligent Cue Creation | Липсва | алгоритъм и accuracy evaluation |
| Dual Player EXPORT | Липсва | независим A/B preview |
| Mix Point Link / Groove Circuit | Липсват | DSP + тайминг тестове |
| LIGHTING / Video / EDIT | Липсват | отделни подсистеми |
| Native Android/iOS | Само PWA | реални мобилни тестове |
| Пълна функционална съвместимост | Не е постигната | tests + hardware certification |

## Приемане преди release

1. Пълният Node test suite минава, включително новите workspace, storage, collection-filter и offline-manifest тестове.
2. В реален Chromium се сменят трите кожи и петте оформления по време на микс с 4 дека, cue, loop, FX, MIDI и запис, без прекъсване и без загуба на state.
3. Визуална проверка на 1280, 1440, 1920 px и мобилен viewport, без изчезващи контроли.
4. Продължителен тест поне 60 минути с реални аудио устройства, на Windows и macOS.
5. Не се правят претенции за официален USB export, PRO DJ LINK, DRM/стрийминг, bit-exact ефекти или хардуерна съвместимост без отделни проверки.

## Употреба

Горе: STYLE → rekordbox-inspired 7. WORKFLOW → Library preparation премества библиотеката напред, без да изключва дековете. LAYOUT избира оформлението. COLLECTION FILTER добавя BPM, KEY и Ready to load критерии. Съществуващият панел за rekordbox XML остава отделно достъпен.

Статусът тук е **source-implemented**. Никакви GUI/physical-device тестове не се заявяват като преминали без действителни резултати.

## Втори етап: реални FX, Cue Assistant и метаданни

Официален източник: https://cdn.rekordbox.com/files/20260409151936/rekordbox7.214_manual_EN.pdf, стр. 41–44 (Intelligent Cue) и 176–184 (Beat/Color/Pad FX).

### Какво е добавено в изходния код

- Четири дека, всеки с два независимо управляеми Beat FX процесора FX1/FX2: ECHO, DELAY, REVERB, FLANGER, PHASER, FILTER и GATE. Всяка единица има ритмична стойност и Wet/Depth. Реализацията е собствен VECTOR Web Audio DSP, а не оригиналният DSP на AlphaTheta.
- SOUND COLOR FX по дек: FILTER с двупосочен COLOR [-1,+1], DUB ECHO, SPACE, CRUSH, JET и NOISE. Неутралният център превключва към отделен сух аудио байпас.
- PAD FX: две банки по 16 бутона и редактор за име на ефект/ритмична стойност; потребителските настройки се запазват в браузъра. Задръж за активиране, освободи за изключване. Текущо ограничение: само един активен Pad FX на дек, без оригинален Release FX или едновременни multi-pad ефекти.
- Интеграция с четирите глобални FX единици: рекордбокс-вдъхновеният сигнал минава през Global Insert FX, Channel Level и PFL; оттам през фейдър/Post FX към master. Съществуващите Traktor/VECTOR ефекти остават активни.
- AUTO/MANUAL Cue Assistant с preview и изрично Save: BPM/beatgrid, waveform пики, локална статистика от запазени cue предпочитания; до 16 Hot Cue и 10 Memory Cue точки, без презапис или дубликати. Това е обяснима евристика, не собственическият трениран модел на rekordbox.
- Collection: жанр, албум, оценка, плюс редактиране на етикет, година и коментари; запазване в IndexedDB чрез съществуващата версия за предотвратяване на паралелно презаписване. XML обменът пренася полетата и преобразува рейтинг между 0–5 звезди и XML 0–255.
- Офлайн PWA кеш v13 включва новите модули; Pad FX пресетите в localStorage все още не са гарантирано включени в пълните XML/JSON архиви.

### Критерии за завършеност

Node и browser тестовете проверяват реални аудиовръзки, Beat/Color/Pad FX, reset/release, cue предложения, metadata редактиране и PWA. Пълно PASS твърдение е допустимо само при завършили зелени GitHub Actions за конкретния commit. Реална съвместимост с AlphaTheta/Pioneer устройства, DVS, USB Export, PRO DJ LINK, стрийминг, звук 1:1 и дълъг live/no-dropout тест не са доказани.


## Трети етап: реален Track Suggestion и Related Tracks / Matching (29.11.2026)

### Официално сверени източници

- [rekordbox 7.x Manual — [Collection], стр. 32–38](https://cdn.rekordbox.com/files/20260409151936/rekordbox7.214_manual_EN.pdf) описва Related Tracks, създаване на Match между две песни, Track Suggestion и режимите **Collection Radar**, **Streaming Radar**, **Era**, **Mood**, **Association**.
- [rekordbox FAQ — Track Suggestion](https://rekordbox.com/en/support/faq/operation-hints-7/) разграничава препоръки от метаданни (Era/Mood/Association) и собственическия AI анализ на Collection/Streaming Radar.
- [rekordbox 7 Overview](https://rekordbox.com/en/feature/overview/) описва Intelligent Playlist, Intelligent Cue Creation и Cloud функции.

### Интегрирано в ORBIT

| Функция | Реална реализация | Лимит |
|---|---|---|
| Track Suggestion — Collection Radar | Независима **локална евристика** върху действителните BPM, key, жанр, етикет и изпълнител | НЕ е AI Radar алгоритъм на AlphaTheta, НЕ възпроизвежда оригиналните резултати |
| Era | Кандидати с близка година, BPM и налични сходни метаданни | Изисква реално попълнена година |
| Mood | Сходство по жанр, темпо и тоналност | НЕ е ML анализ на акустично настроение |
| Association | Сравнява артист, албум, label, composer от локалната библиотека | Няма външен каталог или собственически association модел |
| Related Tracks (BPM + Key) | Проверява реално разстояние на BPM и Camelot съвместимост, с ограничение по BPM | Използва самостоятелен независим ключов анализ |
| Streaming Radar | **Видимо, но забранено (disabled)** | Няма доставчик, достъп/абонамент и лиценз; не се показват изкуствени резултати |
| Track selection | **SYNC MASTER**, четирите заредени дека A–D или конкретна песен от Collection | Не се създава отделна виртуална аудио библиотека |
| Search target | Entire collection или конкретен реален crate / playlist | Само локална колекция |
| Приемателни параметри | BPM tolerance 1–32, съвместима тоналност, само налично аудио, максимум 12 показани предложения | Без скрито обучение, мрежови заявки, rate limiting или provider activity |
| Load to Deck | Директен callback към съществуващата реална \`loadTrack(track,index)\`; спазва блокировките за възпроизвеждащ дек | Неподготвена/липсваща песен не се зарежда |
| Match / Unmatch | Изрично избрана двойка песни се записва локално и се показва при същата референтна песен | До 256 двойки, отделен валидиран каталог; не се променят оригиналните rekordbox XML файлове |

### Файлове, архитектура и защита

- \`rekordbox-suggestions.js\`: pure scoring, mode validators, ключови отношения, атомарен localStorage \`MatchingStore\` с ограничение на размера.
- \`rekordbox-suggestions-ui.js\` и \`rekordbox-suggestions.css\`: responsive details-панел непосредствено над библиотеката, без HTML injection и без привидно работещ стрийминг.
- \`app.js\`: real collection, deck A–D state, crate scope и истински deck load callback. Refresh е batch-нат, работи само когато панелът е отворен.
- Offline allowlist: 103 реални ресурса, service-worker v25, без музика, стрийминг или лични файлове в cache.
- Нови Node/UI unit тестове за всички локални режими, необработени данни, изброяване/филтри, match/unmatch, валидирано хранилище, разрешени файлове, no-fetch и реална библиотека.

### Оставащи липси по официалния rekordbox

**Не са удостоверени или липсват:** Streaming Radar, proprietary AI Radar analysis, Cloud Library Sync/CloudDirectPlay, AlphaTheta USB Export/OneLibrary и PRO DJ LINK, нативен DVS/controller factory HID, лицензирани потокови услуги, оригинални FX алгоритми, LIGHTING/VIDEO/EDIT режими, Groove Circuit/Mix Point Link, native device QA и 60+ минутен реален тест. Новият Track Suggestion не означава пълна функционална еквивалентност. Дизайнът е самостоятелен и не използва фирмени активи.

**Release gate:** PR + Ubuntu/Windows/Chromium & PWA PASS → merge към main → конкретен pin-нат Vercel production commit → 18/18 анонимни HTTPS проверки на \`https://orbit-dj-studio.vercel.app/studio/\`. Не се променя DNS или достъп на други проекти.
