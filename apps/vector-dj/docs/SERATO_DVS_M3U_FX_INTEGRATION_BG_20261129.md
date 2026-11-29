# VECTOR DJ: DVS, M3U, FX и хардуерна съвместимост по документацията на Serato

**29 ноември 2026 г. | Независима реализация | Реални граници на съвместимостта**

## Официални референции

- [Serato: DVS control, ABS/REL/INT](https://support.serato.com/hc/en-us/articles/360004125475-Virtual-Deck-Play-Modes)
- [Serato: DVS waveform/scope диагностика](https://support.serato.com/hc/en-us/articles/202552220-Diagnosing-the-DVS-Scope-Views)
- [Serato: DVS калибрация и ролята на NoiseMap](https://support.serato.com/hc/en-us/articles/202996934-How-to-calibrate-Serato-DJ)
- [Serato: съвместими устройства и лицензи](https://support.serato.com/hc/en-us/articles/202260274-Understanding-Serato-DJ-compatible-hardware-licensing)
- [Serato: хардуерни DVS ограничения](https://support.serato.com/hc/en-us/articles/203401184-Does-my-mixer-controller-interface-support-DVS-in-Serato-DJ-Pro)
- [Serato: Pitch ’n Time DJ/Key Sync изисква лиценз](https://support.serato.com/hc/en-us/articles/207748178-Key-Shift-and-Key-Sync-with-Pitch-n-Time-DJ)
- [Serato: официален актуален каталог DJ-FX/Channel FX](https://support.serato.com/hc/en-us/articles/10271055029263-DJ-FX-Channel-FX-list)
- [Serato: DJ-FX panel, лицензирани Advanced FX](https://support.serato.com/hc/en-us/articles/224970027-Using-DJ-FX)
- [Serato: изнасяне на сесиите от History като .m3u](https://support.serato.com/hc/en-us/articles/223455687-History)
- [Serato: _Serato_ папка и файлове за библиотека](https://support.serato.com/hc/en-us/articles/204022904-What-is-in-the-Serato-folder)
- [Serato: Windows 11 основни поддържани устройства](https://support.serato.com/hc/en-us/articles/4405841177999-Windows-11-Serato-DJ-Pro-DJ-Lite-primary-hardware-compatibility)

Тази документация **не** представлява разрешение за използване на Serato търговски марки, патентовани DSP алгоритми, Noisemap протокол, драйвери, формати и лицензни механизми. VECTOR използва открити потребителски спецификации като ориентир за **собствен** продукт.

## Реализирано с този PR

| Цел | Работеща част | Налични ограничения |
|---|---|---|
| DVS аудиовход | Реално \`getUserMedia\` стерео capture при изрично START MONITOR, Web Audio AudioWorklet с безшумен изход | Няма Serato Noisemap; входът не се счита за валиден, ако устройството е mono или сигналът е нечетим |
| DVS диагностика | RMS L/R, скорост в Hz/% от 1 kHz, посока, coherence и clipping | Това е анализатор на **генеричен стерео quadrature** сигнал, не Serato scope/ABS |
| DVS REL tempo | Контрол само на реалната \`Deck.setRate()\`, с отделен ARM, forward диапазон 0.84–1.16, защита от сигнал/устройство/фон | **Без обратен scratch, ABS позиция, pitch-fader zero calibration, hardware latency certification** |
| Serato DVS ABS/REL/INT | INT е обичайният вътрешен VECTOR transport; отделен REL forward-only експеримент | Не е завършен DVS stack и не работи като сертифициран Serato DVS |
| M3U история | Локален M3U/M3U8 import, предварителен преглед, съпоставяне само по точен файл или точен Artist+Title, създаване на VECTOR crate след потвърждение | Не се четат \`_Serato_\`, \`databaseV2\`, \`.crate\`, \`.subcrate\`; не се вадят cue/beatgrids от Serato tags |
| FX | 13 официални имена на FX като публичен функционален ориентир към активни оригинални VECTOR DSP ефекти; бутон за изключване | Не са лицензирани Serato Advanced FX, вътрешните им DSP пресети или Serato ABI |
| Хардуер | Отчет за браузърните аудиовходове/изходи, Web Audio, Web MIDI, secure context, output selection | Отчетът изрично казва \`seratoCertified:false\`, \`nativeAsio:false\`, \`noisemapDecoder:false\` |
| MIDI | Общо Web MIDI Learn за 16 Scratch Bank pad бутона на A/B и Cue Edit транспортни функции A–D | Изисква ръчно mapping; няма plug-and-play или Serato device unlock |
| Pitch ’n Time DJ | Съществуващ собствен VECTOR Key Lock чрез SoundTouch и beatgrid/BPM синхронизация | Няма лицензиран Serato Pitch ’n Time, и няма еквивалентен Key Sync/Shift |

## DVS лаборатория: начин на работа

1. Отвори **Audio → DVS INPUT LAB**. Мониторът по подразбиране е **изключен** и не иска достъп до микрофона.
2. Натисни **FIND INPUTS**, избери стерео *line* вход на звуков интерфейс. Увери се, че източникът изпраща независими канали с квадратурна фаза. **Плоча със Serato Noisemap не е поддържан вход** и не трябва да се счита за такава.
3. Натисни **START MONITOR**. Браузърът иска разрешение. Ехопотискане, шумопотискане и AGC се заявяват изключени; драйверът и ОС обаче могат да ги наложат въпреки заявката. Анализът е локален.
4. В MONITOR ONLY се показват RMS L/R, измерени Hz, посока и качество; **нищо не променя дека**.
5. За тест с **собствено генериран forward quadrature signal** избери REL forward tempo и дек със заредена, възпроизвеждана песен, без активен Key Lock/loop, след което натисни ARM. Изисква се действително четим сигнал в последните 500 ms. \`Deck.setRate\` се изменя в безопасния диапазон ±16% с ограничена честота на обновяване.
6. При нечетим сигнал, reverse, затваряне/скриване на страницата, прекъсване на устройството или STOP контролът се изключва безопасно. **Звукът от DVS входа се маршрутизира към нулев gain, не към master/cue.** Физическото качество и латентност не са измерени.

**Не използвай модулa за реални сценични сетове без независим хардуерен QA**: WebAudio, browser scheduling, медиарутинг и OS audio devices могат да имат непредсказуема латентност. Липсва директен нативен ASIO/WASAPI DVS backend.

## Обмен на библиотечни данни

- Serato DJ Pro History може да експортира \`.m3u\` към други медиаплейъри. В VECTOR отвори **IMPORT M3U HISTORY / STANDARD PLAYLIST**, посочи файла и натисни **PREVIEW MATCHES**.
- Не се отварят мрежови URL адреси, не се извлича музика, не се обработва \`file://\` като разрешение за четене на диск и не се търси чужд профил.
- Пътят служи **само** като текстов идентификатор за съпоставяне с песен, която вече е в IndexedDB. Съпоставянето пази оригиналния ред и повтарящите се записи. При повече от едно съвпадение се маркира *ambiguous* и се пропуска.
- Натисни **CREATE CRATE FROM MATCHED TRACKS**, след като си проверил броя на намерените/липсващите/двусмислените редове. Не се презаписва Serato или локална песен; създава се нов собствен VECTOR crate.
- \`.m3u/.m3u8\` няма cue точки или metadata, необходими за директен 100% импорт. Закритите Serato binary формати не се четат.

## FX спрямо публичния каталог

В панела **SERATO DJ-FX REFERENCE** можеш да прилагаш вече работещите независими VECTOR Rack ефекти:

| Публично име на Serato DJ-FX | Собствен VECTOR DSP |
|---|---|
| HPF, LPF | \`Filter\` с **различни реални параметри** |
| Flanger | \`Flanger\` |
| Echo, Echo Out, Delay, Ping Pong Delay | \`Delay\`, **не sound-identical** |
| Reverb | \`Reverb\` |
| Phaser | \`Phaser\` |
| Bitcrush | \`Digital LoFi\` |
| Distortion | \`Mulholland Drive\` |
| Tremolo | \`Gater\` |
| Turntable Brake | \`Turntable FX\`, оригинален AudioWorklet ефект |

Няма обход на Serato DJ Suite или лицензните проверки. Не е доказан идентичен звук, а някои фамилии са само функционални приближения. Няма сертифициран импорт на Serato FX presets.

## Проверки

- \`tests/dvs-lab.test.mjs\`: детерминистичен 48 kHz PCM stereo quadrature, forward/reverse, amplitude, coherence, mono/clipping/low-rate отказ; реален AudioEngine Deck tempo follow, loss disarm и безопасен отказ при reverse.
- \`tests/m3u-library.test.mjs\`: M3U parser, UTF-8, точен Artist+Title/filename matching, duplicate order, missing/ambiguous и remote URL отказ.
- \`tests/serato-open-integration-ui.test.mjs\`: DOM/device permissions без подканване при mount; FX real rack events; M3U preview → confirm; MIDI targets.
- \`scripts/browser-acceptance.mjs\`: истински Chromium UI проверява, че DVS е privacy opt-in, FX reference променя действителен DSP и M3U History създава crate; този тест не доказва работата на физически DVS вход.
- PWA static shell версия **v21**, 98 изрично разрешени файлове. Декодирана музика и входен DVS сигнал никога не се кешират като ресурси.

## Какво остава за действителна професионална съвместимост

**Serato Noisemap ABS/REL, пълно обратно scratch възпроизвеждане, патентовано Pitch ’n Time DJ, собственическите Serato бази/метаданни и лицензираните Advanced FX не са изпълнени.** Изискват собствена законна технологична реализация със специфични права и/или официална интеграция. Реалното устройствено потвърждение трябва да е по конкретен контролер, фирмуер, драйвер, звуков интерфейс и ОС. Разработените общи Web MIDI/Audio функции сами по себе си не са сертификация.

Поддържай отделни доказателства за \`source-implemented\`, \`browser-tested\`, \`real device verified\` и \`official Serato-certified\`; последните две **не** се твърдят тук.


## Поправки след одит на PR #15 (PR #16)

- **Electron Windows:** HTTP permissions policy вече допуска само microphone=(self), camera=() и geolocation=() остават забранени. На всеки нов Electron session независимият DVS line input изисква изричен native диалог (Deny/Allow). Заявката трябва да е mediaTypes=['audio']; видео и display-capture се отхвърлят; разрешението не се пази между сесиите. Не е извършен физически USB/audio device QA.
- **REL ↔ Tempo Automation:** ако след ARM се активира нова scheduled rate/tempo follow операция, DVS follow се самоизключва, без да отменя графика.
- **M3U правилност:** символите # и ? са валидни буквални части от filesystem имена; file:/// URL query/fragment се премахват **преди** декодиране. Не съвпадат различни файлове само заради отпаднал суфикс.
- **M3U async сигурност:** нов избор на файл прекъсва текущия preview token; късно завършилото четене на предишен файл не може да разреши бутона CREATE CRATE.
- PWA offline cache е обновен до **v21**.
- Chromium Global FX restore приемателният тест чака за IndexedDB песни след page reload, вместо да счита празна библиотека за неизправност на FX.

**Важно:** Electron разработката съдържа разрешителния код, но без проверка на реално устройство и системни microphone permissions това не е доказателство за работещ DVS на Windows 11.
