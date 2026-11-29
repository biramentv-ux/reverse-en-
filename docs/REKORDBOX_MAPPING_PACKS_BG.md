# VECTOR DJ · rekordbox / Pioneer DJ / AlphaTheta MIDI Mapping Library

## Какво е интегрирано

В съществуващия прозорец **MIDI** има отделен раздел **rekordbox / Pioneer DJ / AlphaTheta · 43 MAPPING PROFILES**. Разделът е част от оригиналния `MidiRouter`, не отделно демо. Работи с вече даденото изрично Web MIDI разрешение и избрания физически MIDI вход.

Функции:
- Каталог от **43 модела**, пренесени по имена от [официалния списък на rekordbox](https://rekordbox.com/en/support/link/).
- Търсене, филтри **DDJ**, **XDJ / all-in-one**, **CDJ / players**, **DJM / mixers** и показване на подробен списък от реално съществуващи VECTOR target функции.
- **13 DDJ guided MIDI Learn профила** за софтуерни функции, които могат да се изпълняват **само ако съответният физически контролер и браузър действително излъчват обикновени Web MIDI Note/CC**. При всяка стъпка се засичат истински номер, канал и тип на физическия контрол.
- **30 профила с протоколно ограничение**, които са **само каталог**, без фалшиви Note/CC или обещание за PRO DJ LINK/HID драйвер. Те не позволяват Guided Learn, докато няма независимо валидиран протоколен модул или собствен USB MIDI режим.
- Разпознаване **по име на избран MIDI порт** като удобна подсказка. Името **не удостоверява** VID/PID, firmware, factory mapping или физическа съвместимост; не се отварят портове автоматично.
- Експорт на JSON **план** `vector-rekordbox-learning-pack`. След обучаване истинските MIDI назначения се записват от съществуващия MIDI Export като **операционен `vector-midi` v1**. Това е поддържаният import формат на VECTOR.
- **Универсална работеща VECTOR 2/4-deck Note/CC схема**, която може изрично да се приложи върху избрания MIDI вход. Тя **замества** всички текущи назначения след потвърждение. Не е фабричен rekordbox preset и работи без Learn само ако сам програмираш физическия контролер да изпраща тези канали/адреси.
- MIDI Learn с **Skip / Stop / сохранение на вече научените назначения**, едновременно стартиране на Traktor и rekordbox wizard-и не е позволено.
- Работи офлайн в общия уеб/desktop/PWA shell. Мобилното приложение получава новите файлове в offline ресурсите, но **Safari/iOS няма гарантиран Web MIDI**, WebView не заменя нативните USB драйвери, HID или PRO DJ LINK.

## Изброени модели (43)

| Категория | Модели | Налична във VECTOR функция |
| --- | --- | --- |
| DDJ контролери, 13 | DDJ-GRV6, DDJ-FLX10, DDJ-FLX6-GT, DDJ-FLX6, DDJ-FLX4, DDJ-FLX2, DDJ-REV7, DDJ-REV5, DDJ-1000, DDJ-800, DDJ-400, DDJ-200, DDJ-XP2 | Подготвен Guided MIDI Learn, само при изрично избран стандартен MIDI вход |
| All-in-one, 8 | OPUS-QUAD, OMNIS-DUO, XDJ-AZ, XDJ-AN, XDJ-XZ, XDJ-RX3, XDJ-RX2, XDJ-RR | Catalog + protocol gated; не е доказан VECTOR Plug & Play |
| CDJ / Player, 9 | CDJ-3000X, CDJ-1500X, CDJ-3000, CDJ-2000NXS2, CDJ-900NXS, CDJ-350, XDJ-1000MK2, XDJ-700, PLX-CRSS12 | Catalog + protocol gated; никаква фиктивна HID/PRO DJ LINK реализация |
| DJM миксери, 13 | DJM-V10, DJM-V10-LF, DJM-V5, DJM-A9, DJM-A7, DJM-900NXS2, DJM-750MK2, DJM-450, DJM-250MK2, DJM-S11, DJM-S9, DJM-S7, euphonia | Catalog + protocol gated; няма автоматично аудио/ASIO/DVS маршрутизиране |

Източник на наименованията и официална функционалност за **rekordbox**, **не** гаранция за VECTOR: <https://rekordbox.com/en/support/link/>.

## Обучаеми функции

DDJ PERFORMANCE профилите съдържат до **123 стъпки за 4 дека**, включително Play/Pause, Cue, Sync, PFL, Loop 4, Loop OFF, Key Lock, Hot Cue 1–8, Volume, Tempo, High/Mid/Low, Filter, Echo/Room, FX 1/2 ON + Wet, Beat Jump ±4, Sampler Pad 1–4, crossfader, master и cue/master mix.

DDJ-XP2 предлага **44 стъпки** за performance pads, 16 hotcues за два дека, loop и beat jump, и 4 sampler pads. Това е предложена VECTOR layout последователност, не копие на физическите банкови режими на DDJ-XP2.

### Как се използва

1. Отвори desktop VECTOR DJ или съвместим Chromium браузър → **MIDI**.
2. Натисни **MIDI Connect** и разреши браузърния достъп. Избери физическия USB MIDI вход. Ако няма такъв, използваният режим/драйвер/браузър не предоставя необходимия Web MIDI интерфейс. **Не** се опитвай да преодоляваш HID/PRO DJ LINK с фалшиви контролни адреси.
3. От новия **rekordbox / Pioneer DJ / AlphaTheta** раздел избери категория и модел. За DDJ може да предложиш модел от името на USB MIDI порта, но го потвърди ръчно.
4. Експортирай старата карта с **MIDI Export**. Стартирай **Guided MIDI Learn**. На всяка стъпка натисни конкретния бутон или завърти контрол. Номерът и каналът се запомнят от **реалния входен MIDI пакет**, без да се пуска звук при обучаване.
5. Използвай **Skip / Stop** при липсващи функции или по-ограничен контролер. Вече наученото се запазва.
6. Направи тест с **намален Master volume**, като провериш моментни бутони, release, fader pickup, jog/Shift банки и MIDI конфликти. Експортирай оперативната `vector-midi` v1 карта, съхрани резервно копие и ретаргетирай входния порт при преместване на друга машина.

### Опционална VECTOR програмируема схема, не factory mapping

Избереш 2 или 4 дека → **Apply user-programmable Note/CC map**:

- MIDI channels 1–4 (в JSON каналите са **0–3**) = Deck A–D.
- Notes 36–42: Play, Cue, Sync, PFL, Loop 4, Loop OFF, Key.
- Notes 44–51: Hot Cue 1–8.
- CC 20–27: Volume, Tempo, High, Mid, Low, Filter, Echo, Room.
- Канал 1, CC 50: Crossfader; канал 1, CC 51: Master.
- 2 дека = **48** назначения, 4 дека = **94** назначения.

За този shortcut физическото MIDI устройство **трябва да бъде конфигурирано** да изпраща точно тези съобщения. Не ги приемай за оригинални адреси на DDJ-FLX4/FLX10/GRV6.

## Какво не е реализирано

- Не се копират фабрични Pioneer DJ / AlphaTheta `MIDI IN` и `MIDI OUT` стойности без документация и тест на контролер. Официалният [rekordbox 7 MIDI LEARN Operation Guide](https://cdn.rekordbox.com/files/20241203210623/rekordbox7.0.5_midi_learn_operation_guide_EN.pdf) обяснява import/export на rekordbox настройки, но тези файлове **не са** `vector-midi` v1. **Няма директен конвертор** между формата на rekordbox и VECTOR.
- Тази библиотека не реализира интеграция с **PRO DJ LINK**, Ethernet/CDJ browser protocol, скреч jog с висока резолюция, моторизиран jog, RGB/pad LED обратна връзка, вградени дисплеи, драйверни аудиоинтерфейси, DVS или ексклузивен HID протокол. Съществуващият отделен **HARDWARE LAB** позволява само изрично разрешена обща MIDI LED обратна връзка и read-only NI HID диагностика; не сертифицира Pioneer DJ контролери.
- Стандартният `MidiRouter` разрешава **максимум 128** едновременно активни входни назначения. Learned MIDI control не може да се свърже с два различни VECTOR targets със същия порт, канал и адрес.
- На iOS Safari, Android WebView и някои desktop браузъри Web MIDI може да отсъства; визуална идентичност на приложението **не** означава USB driver поддръжка.
- **0 / 43** физически проверени / сертифицирани контролери. Матрица: `docs/REKORDBOX_CONTROLLER_ACCEPTANCE.json`. Не се твърди пълна хардуерна съвместимост.

## Автоматизирани тестове

```bash
node --test apps/vector-dj/tests/rekordbox-mapping-packs.test.mjs apps/vector-dj/tests/rekordbox-mapping-ui.test.mjs
node --test tests/pages-build.test.mjs
node apps/vector-dj/scripts/build-ios-assets.mjs
```

Изходни файлове: `apps/vector-dj/public/rekordbox-mapping-packs.js`, `rekordbox-mapping-ui.js`, интеграцията в `midi-ui.js`, `midi.css`, `web-app-shell.json` и `service-worker.js`.

Следващи реални **hardware acceptance** етапи: конкретен firmware и версия на ОС, USB MIDI/HID идентификация, press/release/Shift банки, LED, jog и fader pickup на истинско устройство; едва тогава работещ профил може да бъде маркиран като проверен Plug & Play. 
