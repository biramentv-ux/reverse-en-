# VECTOR DJ: TRAKTOR KONTROL MIDI Starter Packs

## Доставка

В меню **MIDI → TRAKTOR KONTROL · 18 MAPPING STARTER PACKS** са включени 18 именувани профила по модел, готови последователности от VECTOR DJ targets (play, cue, 16 hotcues, loops, mixer EQ, tempo, FX според типа) и помощ за включване на MIDI Mode. Избраният модел може да експортира отделен JSON план (`vector-traktor-learning-pack`), но това **НЕ е готова фабрична MIDI карта**: точните съобщения Note/CC/channel се научават с физическото устройство.

Официални източници:
- NI MIDI mode per model: https://support.native-instruments.com/support/solutions/articles/69000880031-native-instruments-switching-your-controller-to-midi-mode
- NI controller setup inventory: https://support.native-instruments.com/support/solutions/articles/69000879434-traktor-controller-setup-guide
- NI Controller Manager, MIDI/HID/NHL differences: https://support.native-instruments.com/support/solutions/articles/69000879471-how-to-use-the-controller-manager-in-traktor

## Модели, включени в библиотеката

| Серия | Модели | Режим |
| --- | --- | --- |
| MX | MX2 | MIDI Learn |
| S2 | S2 MK1, S2 MK2, S2 MK3 | MIDI Learn |
| S3 | S3 | MIDI Learn |
| S4 | S4 MK1, S4 MK2 | MIDI Learn |
| S4 | S4 MK3 | Само каталог: нативният протокол още не е интегриран |
| Performance | S5, S8, D2 | MIDI Learn, без екранна / RGB / jog сертификация |
| X1 | X1 MK1, X1 MK2, X1 MK3 | FX/transport MIDI Learn |
| F1 | F1 | Pad MIDI Learn (НЕ пълна NI Remix Deck HID функция) |
| Z1 | Z1 MK1, Z1 MK2 | Mixer MIDI Learn |
| Z2 | Z2 | Mixer MIDI Learn |

Не са включени `Komplete Kontrol` или `Maschine` като TRAKTOR KONTROL DJ конзоли. При липсващ модел използвай обикновен MIDI Learn на VECTOR.

## Реално използване

1. Отвори VECTOR DJ на Windows/macOS в Chrome/Chromium или desktop Electron, изрично разреши **MIDI Connect**, избери конкретен вход.
2. Превключи физическия контролер в **MIDI Mode** с комбинацията, показана в профила. Някои модели изискват актуален firmware и преизключване на USB. Оригиналният NI Native/NHL режим не е Web MIDI.
3. Експортирай сегашната карта с **Download mapping JSON**, преди да променяш настройки.
4. Избери модел, натисни **Start guided MIDI Learn**. За всяка функция натисни или завърти съответния физически контрол. Може да пропускаш стъпки; оригиналният `MidiRouter` проверява тип, канал, адрес, дублирани източници и размер.
5. На края използвай **MIDI Export**: това е вече операционната карта `vector-midi` v1 с реално засечените MIDI номера и ID на входа. Зареждай чрез съществуващия Import с опция **retarget selected input** след смяна на MIDI ID/машина.
6. Провери всички действия със спрян звук и тестово аудио. Няма физически проверени или сертифицирани mappings за изброените модели.

### Готов за програмиране универсален reference map

Допълнителният бутон **Apply programmable reference CC layout** зарежда истинска валидна `vector-midi` v1 карта за 2 дека (A/B), но **замества всички текущи mapping записи** след потвърждение. Тя използва изрично дефинирана от VECTOR схема:

- MIDI канал 1 = Deck A, канал 2 = Deck B (каналите в кода са 0/1).
- Notes **36..42**: Play, Cue, Sync, PFL, Loop 4, Loop Off, Key.
- Notes **44..51**: Hot Cue 1..8.
- CC **20..27**: Volume, Tempo, High, Mid, Low, Filter, Echo, Room.
- Канал 1, CC **50**: Crossfader; CC **51**: Master.

Тази схема може да работи без Learn **само когато ти настроиш programmable MIDI устройството да излъчва точно тези съобщения**. Това не са официалните фабрични адреси на NI S2/S3/S4/X1 и не се предлага като Plug & Play.

## Какво не обещава пакетът

- `.tsi` е формат за TRAKTOR Pro Controller Manager. VECTOR приема само собствени `vector-midi` JSON карти; `vector-traktor-learning-pack` JSON е план за Learn, а не работещ импорт за MIDI Router. **Няма двупосочен конвертор TSI↔VECTOR.**
- MIDI режимът не замества нативни NHL/HID функции, моторизиран jog, висока резолюция, дисплеи, RGB LED feedback, DVS, аудиоинтерфейси или ASIO. NI S4 MK3 е включен като каталог, но **не** като работещ Web MIDI профил, защото официалната NI таблица не го посочва като превключваем в MIDI mode.
- Съществуващият VECTOR MIDI е на базата на Web MIDI input (но не всеки браузър го поддържа, особено Safari/iOS); текущият MIDI router ограничава до 128 входни mappings. Висока резолюция, NRPN, SysEx, Jog Touch и системни driver процедури не са реализирани.
- Реален Plug & Play профил за даден контролер изисква публикувани и проверени factory MIDI адреси, устройство за тест, контрол на фирмуер версията, тест на банки и двупосочната LED комуникация. Добавяне на име в каталога не е физически тест.

## QA

`node --test apps/vector-dj/tests/traktor-mapping-packs.test.mjs apps/vector-dj/tests/traktor-mapping-ui.test.mjs apps/vector-dj/tests/midi-ui.test.mjs`

Целта е вярна, документирана и защитена база за специализирани моделни mapping пакети, без неверни твърдения за „100% поддържани конзоли“.

## Hardware Lab (същият MIDI панел)

Добавено е ръчно разрешавано **MIDI LED output feedback** от научените състояния на бутоните и **read-only WebHID capture** на NI устройства. Няма сертифицирани factory output адреси и не се изпращат непроверени HID отчети. Виж [TRAKTOR_HARDWARE_LAB_BG.md](./TRAKTOR_HARDWARE_LAB_BG.md) и [матрицата за физически тестове](./TRAKTOR_HARDWARE_ACCEPTANCE.json).
