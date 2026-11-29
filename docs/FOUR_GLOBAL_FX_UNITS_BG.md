# VECTOR DJ: четири глобални FX Units и маршрутизиране

**Реализация:** `apps/vector-dj/public/global-fx-matrix.js`, `global-fx-ui.js`, `traktor-fx-web.js` и `engine.js`. Текущият код е **самостоятелна браузърна DJ система**, не Native Instruments DSP.

## Проверена официална спецификация

Според Native Instruments Traktor Pro 4:

- [Traktor Overview → FX Units](https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/traktor-overview.html): 4 FX Units, 2 активирани по подразбиране, свободно присвояване на всяка единица към канал A–D или към **няколко канала едновременно**, Single/Group/Pattern Player.
- [Advanced Operation → Enabling FX Unit 3 and FX Unit 4](https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/advanced-operation-of-traktor.html): включване на FX Unit 3 и FX Unit 4 от Preferences; избор на маршрута Insert, Send или Post-Fader.
- [Advanced Operation → Send FX](https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/advanced-operation-of-traktor.html): **Send FX е наличен само в External Mixer Mode** и изисква отделни Input FX Send и Output Send на аудиоинтерфейс, свързани с хардуерен миксер. Векторният **internal AUX send НЕ е същото**.

## Какво работи във VECTOR

| Контрол | Състояние |
|---|---|
| 4 глобални FX Units | Реално свързани към AudioEngine |
| Assign FX1–FX4 към A/B/C/D, независимо | Работи и е проверено |
| Един FX Unit към множество декове | Настройките са споделени; отделни реални DSP инстанции за всеки дек |
| Single FX | Работи |
| Group FX от 3 последователни процесора | Работи |
| Insert pre-fader | Действително преди каналния level/fader |
| Post-Fader | Действително след каналния level/crossfader |
| Internal AUX send | Работи с **wet-only return**, но не замества външен Traktor Send |
| CUE/PFL | Insert ефектите се чуват в PFL; Post-Fader и AUX не се връщат в PFL |
| MIDI mapping | FX1–4 deck assignment, effect toggle, amount и параметри |
| Преносими FX presets | JSON export/import с проверка на schema и позволени FX |
| Сесийна устойчивост | Настройките се пазят в локален storage; няма автоматично включване на FX при стартиране на аудио без потребителско действие |
| Full audio backup | Настройките на FX1–4 са включени в бинарния архив/restore с предварителна проверка |

### Включване през браузър

1. Отвори `VECTOR DJ → FOUR CHANNELS → GLOBAL FX UNITS 1–4`.
2. Избери единица и режим **SINGLE / GROUP**; по подразбиране всички са **неприсвоени**, за да няма неочакван обработен звук.
3. Избери **INSERT**, **POST-FADER** или **INTERNAL AUX SEND**. За Insert избери например FX 1 → Delay и постави отметка **Deck A**. Възпроизведи песен на A и сравни със състоянието без назначение.
4. Промени DRY/WET, ON и параметрите; всички включени канали на глобалната единица получават една и съща настройка.
5. Използвай **Export FX preset** за отделен JSON файл или импортирай файл, съвместим със schema 1. Включи целия FX preset в **пълния binary archive на библиотеката**, заедно с песните и плейлистите.

### Аудиограф

```text
Deck A/B/C/D decode → EQ/filter → legacy Echo/Room → per-deck FX rack
                           → Global FX Units 1 → 2 → 3 → 4 [INSERT]
                           → channel level → VU → crossfader
                           → Global FX Units 1 → 2 → 3 → 4 [POST-FADER]
                           → master → limiter → master recorder / output
                                     ↑
  [INTERNAL AUX] post-crossfader tap → FX rack wet-only → master
```

Това е четириканална **независима** обработка под една обща конфигурация на FX Unit. Запазени са независимите volume/crossfader пътища на дековете. Ефектите могат да добавят latency/feedback в аудиото, но допълнителната графова маршрутизация не предоставя обещания за нулеви dropouts.

## Защитни граници

- **Няма разрешено копиране на собственически NI алгоритми, модели, пресети или интерфейсни ресурси.** Имена и функционална структура се използват само като съпоставителна справка.
- Резултатът **не е bit-identical** Traktor 4. Дори със същите параметри няма доказана идентичност на filter curves, feedback, saturation, transient behavior, Freeze или голям брой оригинални патерни.
- **Pattern Player** в глобалните единици още не е внедрен.
- Няма режим **External Mixer Send** с physical send/return. Internal AUX не трябва да се рекламира като реален еквивалент.
- Няма измерен 60-минутен физически FX soak под Windows с ASIO/WASAPI, няма измерен sample-accurate latency или CPU budget с 4 Deck × 4 global FX Units × Group FX.
- Няма сертифициране с актуален лицензирана Traktor Pro 4 инсталация и A/B референтни записи; 12 от 43 Deck FX остават исторически съпоставени кандидати.

## Автоматично приемане

- **[Chromium run #46206580684](https://github.com/biramentv-ux/reverse-en-/actions/runs/46206580684): 17/17 PASS.** Четирите Unit панели, възстановяване на локални FX assignment настройки и реална аудиопромяна с Insert/Post-Fader/AUX са измерени в `OfflineAudioContext`.
- `apps/vector-dj/tests/global-fx-matrix.test.mjs`: проверки на 4 x 4 assignment matrix, bypass/insert/post/aux изолиране, wet-only send, Group settings, JSON schema и malformed input.
- `apps/vector-dj/tests/full-backup.test.mjs`: проверка на roundtrip с FX preset и rejection на невалидно име.
- **CI за конкретния последен commit се проверява отделно**. Успешна предходна браузърна проверка не е доказателство за бъдещ commit.

## Остава за 100% проверим паритет

Пълно съвпадение на 43+9 актуални имена, параметри и оригинални бутони; истински NI Pattern Player; външен хардуерен Send, factory snapshot/preset поведение, sound-matching към лицензирани референтни записи, ефектен graph saturation/feedback и качествен профил на дълъг сет. Подробните задачи се следят в [Issue #4](https://github.com/biramentv-ux/reverse-en-/issues/4).

**Качествена дефиниция:** Браузърните unit test и smoke test успехи доказват конкретни реализирани функции. **Не доказват 100% звукова и функционална идентичност с Traktor Pro 4.**

## Допълнителна акустична верификация

Нов `scripts/fx-reference-compare.mjs` позволява [битово и сигнално сравнение с лицензирани WAV референции](FX_AUDIO_REFERENCE_QA_BG.md), включително корелация, RMS, SNR и sample shift. До получаването на реални NI референтни записи, **100% sonic parity остава непотвърдено**.
