# VECTOR DJ × Serato DJ Pro: функционална съпоставка

**Дата на техническия одит:** 29 ноември 2026 г.  
**Референтен продукт:** Serato DJ Pro; официалните download/manual страници са основен източник. Към датата на проверката официалната страница за изтегляне посочва **Serato DJ Pro 5.1.0**.  
**Статус:** независима имплементация на близки DJ работни процеси в VECTOR DJ. **VECTOR DJ не е продукт на Serato, не използва Serato код/DSP, не носи Serato лицензи и няма официална Serato хардуерна сертификация.**

## Източници на истината

1. [Официално ръководство Serato DJ Pro](https://support.serato.com/hc/en-us/categories/202698038-Serato-DJ-Manual)
2. [Serato DJ Pro 4.0 UI преглед (каталог на функциите)](https://support.serato.com/hc/en-us/articles/14173738028175-Software-Overview-Serato-DJ-Pro-4-0)
3. [Scratch Banks: назначаване на песни, Cue Start, Key Lock, Repeat, restore](https://support.serato.com/hc/en-us/articles/360002234676-Using-Scratch-Banks-with-Serato-DJ-Pro)
4. [Serato Flip: Record, Start, On, Loop, Save, Loop Snap](https://support.serato.com/hc/en-us/articles/203157550-Serato-Flip-User-Guide)
5. [Cue Loops: поведение в Serato DJ Pro 5.0+](https://support.serato.com/hc/en-us/articles/18050017443087-Cue-Loops)
6. [Serato DJ Pro downloads](https://serato.com/dj/pro/downloads)

## Матрица

Термини: **Изпълнява се** означава, че функционален код действително извършва описаното действие; **Частично** означава самостоятелна приближена функционалност със значими разлики; **Не** означава липсващ протокол/хардуер, а не просто липсващ бутон.

| Serato DJ Pro функционалност | VECTOR DJ реално състояние | Изрични ограничения |
|---|---|---|
| Scratch Banks: назначаване на трек към pad | **Изпълнява се:** 4 × 8 локални песенни референции, банки, избор на A/B | Не отваря Serato database, няма plug-and-play hardware pad mapping |
| Scratch Banks: Start Point | **Изпълнява се:** Track Start или един от 16 налични Hot Cues | Невалиден/несъществуващ Cue отказва **преди** зареждане |
| Scratch Banks: Key Lock | **Изпълнява се:** реалният VECTOR audio Deck.setKeyLock() | SoundTouch/pitch-lock, **не Serato Pitch 'n Time** |
| Scratch Banks: Repeat | **Изпълнява се:** естествен край на дек връща запазен start point и стартира отново | Не е sample-exact gapless loop; няма DVS cross-deck hardware |
| Scratch Banks: Shift Restore | **Изпълнява се:** връща предишна песен и запазена позиция, само в паузиран дек | Restore е сесийно, не се записва между рестартирания |
| Scratch Banks: активни 2 дека | **Изпълнява се:** A/B; другите C/D остават налични за normal mixing | Споделен набор от 8 pad назначения за A/B |
| Flip: Record Cue Point automation | **Изпълнява се:** реални натискания на вече записани Hot Cue pad-ове | Не записва автоматично всяка Censor/DVS/Jog hardware операция |
| Flip: Start, On/Off | **Изпълнява се:** изпълнява запазени cue seeks чрез Web Audio clock | Управление по browser animation frames; не гарантира sample-accurate scheduling |
| Flip: Save, rename, delete, Loop | **Изпълнява се:** 6 edits/track, ограничена последователност, локални данни | Не се записва в оригиналния аудиофайл и не съвпада със Serato Flip format |
| Flip: Loop Snap | **Частично:** изравняване до най-близката следваща цяла бийтова дължина | Не следва сложен променлив Beatgrid по целия запис; няма NI/Serato алгоритми |
| Flip: Censor recording | **Не:** липсва запис на Censor като част от automation | Reverse hold на дековете е отделна функция |
| Съдържание на Serato .crate / .subcrate | **Не:** използва оригинални VECTOR crates и JSON архив | Няма съвместим Serato parser/writer |
| Smart Crates / library filters | **Частично:** VECTOR Smart Playlists AND/OR, BPM, Key, Rating и други | Различен критерий/формат от Serato Smart Crates |
| Cue Points / Cue Loops | **Частично:** 16 Hot Cues и запазени Hot Loops | Вкл. особености на Serato 5.0+ не са гарантирани на 100% |
| Beat Jump / Manual Loops / Auto Loops | **Частично:** работят реалните transport операции | Няма математическа/хардуерна идентичност за всички случаи |
| Slip Mode / Censor | **Частично:** VECTOR Flux и PCM Reverse Hold | Отделен път, не идентични Serato Slip/Censor алгоритми |
| Platter / Turntable feel | **Частично:** waveform, transport и time stretch | Няма физически jog/DVS jitter/latency тестове |
| DVS: ABS/REL/CD/Vinyl | **Не** | Няма Serato timecode decoder, оборудване или сертификация |
| Ableton Link peer | **Не** | Вътрешният BPM/Phase sync не е Link протокол |
| Serato Stems | **Частично:** зареждане на четири предварително разделени stem файла | Не е нативният Serato Stems splitter; AI ONNX не е доказан пълен заместител |
| FX & Channel FX | **Частично:** независим Web Audio FX граф и NI/rekordbox-inspired rack | НЕ Serato лицензирани FX/DSP |
| Serato Sampler (32, 4 banks) | **Частично:** 4-падов sampler и отделен VECTOR Remix Grid 4×16 | Различна архитектура, mapping и UX |
| Key Lock / Sync | **Частично:** audio time-stretch + BPM/grid phase sync | Не е Serato Pitch 'n Time, няма пълна Sync hardware semantics |
| Recording | **Изпълнява се:** реален MediaRecorder WebM master bus | Не произвежда нативни Serato сесийни формати |
| MIDI Mapping | **Частично:** Web MIDI Learn за поддържани браузъри/устройства | Няма plug-and-play mapping за Serato-licensed hardware |
| Library / History / Backup | **Изпълнява се:** местна IndexedDB библиотека, crates, история и .vectorbackup | Сертифициран обмен с Serato Library **не** е реализиран |
| Streaming / Serato account / subscriptions | **Не** | Не се заобикалят DRM, платени планове и авторизационни системи |

## Техническа реализация

### Scratch Banks

- \`public/serato-scratch-banks.js\`: строга структура 4 банки × 8 pad референции, начален Hot Cue индекс (или Track Start), Key Lock и Repeat; атомарна валидация и JSON import/export.
- \`public/serato-scratch-banks-ui.js\`: две осемклетъчни редици за Deck A/B. Задаване на песен от локална библиотека, Shift-click restore на предишната песен и позиция.
- Използва същия \`loadTrack()\`, \`Deck.setKeyLock()\`, \`Deck.seek()\`, \`Deck.play()\` и \`Deck.onended\` като останалите функции. **Не може да замени възпроизвеждаща песен без Pause; липсващ файл или Cue е блокиран преди замяната.**
- Повторение само след естествен край, когато активната Scratch assignment все още съответства на реално заредената песен.
- Съхранява само локален \`trackId\`, настройки и JSON, **никога audio bytes**.

### Cue Edit Automation, независимо от Serato Flip

- \`public/serato-cue-edits.js\`: \`CueEditAutomation\` записва успешно извикани Hot Cue действия, свързани с audio-clock timestamps; записът стартира от първото действие.
- При STOP се създава draft, който може да се Save/Rename/Loop. При START се изпълняват последователни реални seek операции и възстановява записаните Hot Loop региони по аудиочасовника. Автоматизацията не спира или замества оригиналния аудиофайл.
- Максимум 6 редакции на песен, 128 cue actions и 600 секунди timeline, до 200 песенни референции. Настройките се пазят в localStorage като оригинални VECTOR данни и в \`.vectorbackup\`.
- **Недостиг спрямо Serato Flip:** няма Serato metadata tags, hardware controls, запис на Censor, интегрирани Slip/Reverse действия, пълна обработка на семантика при намеса на потребителя в записа или sample-accurate scheduler. Browser rAF може да бъде throttled в background tabs. Поставяй реалните сетове на преден план и прави отделен device QA.

### Backup и сигурност

- \`public/full-backup.js\` валидира двата нови storage keys при export и import и ги включва в пълния локален архив. Не се пипат оригинални Serato файлове.
- Аудио остава на клиентското устройство. JSON импорти имат максимални размери, структури с ограничения, без \`eval\` или remote code.
- PWA offline cache **v19**, allowlist \`web-app-shell.json\`: старите пакети v17/v18 се заменят след първото успешно online cache обновяване.

## QA

- \`tests/serato-performance.test.mjs\`: валидиране, ограничаване на референциите, cue start, session restore, capture/sequencing/loop/snap.
- \`tests/serato-performance-ui.test.mjs\`: реални DOM взаимодействия + Web Audio fake clock, без да се твърди, че fake clock доказва акустичното качество.
- \`scripts/browser-acceptance.mjs\`: реален Chromium browser smoke, offline PWA и audio processing тестове.
- Задължително за release: Node Windows+Linux, Chromium UI, OfflineAudioContext, проверка на портативния архив, regression за несъществуващ Cue и за забрана на Scratch load в свирещ дек.
- **Няма** физически tests за Rane/Pioneer/Numark controllers, Serato DVS, ASIO/WASAPI latency, iOS hardware audio или лицензирани Serato FX. Тези редове остават непокрити.

## Правен обхват

Serato, Serato DJ Pro, Serato Flip, Scratch Banks и Pitch 'n Time са марки/функции на техните съответни собственици. Този проект използва публичната документация **само за описване на функционално поведение**. Не копира изходния код, графичните ресурси, комплектите, документационния текст или защитените Serato формати. VECTOR DJ не е афилиран със Serato.

## Корекции след автоматичния code review (PR #14)

- Scratch Bank извиква `engine.init()` преди първоначален достъп до `engine.decks`, така че работи и от чисто зареден браузър без предишен Play.
- При обикновено зареждане на песен от библиотеката `ScratchBankSession` се прекъсва. Така Shift Restore не може да върне стара песен върху по-нов избор на DJ.
- При Save на нов Cue Edit UI избира новия запис и чак тогава възстановява NAME/LOOP. Редакциите не се презаписват с настройките на предишния запис.
- Записан Hot Loop пази своя `{start,end}` регион. При replay той се активира чрез реалния `Deck.setLoopRegion()`; следващият обикновен Cue го изключва съгласно записания audio state.
- Пълният локален архив пренася и валидира тези loop метаданни. Кешът v19 обновява съществуващите PWA клиенти.
