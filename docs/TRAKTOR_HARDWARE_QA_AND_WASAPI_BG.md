# VECTOR DJ: Traktor hardware acceptance + Windows WASAPI output selection

## Реално интегрирано

Тази надстройка добавя два независими компонента към VECTOR DJ:

1. **Реален избор на Windows WASAPI възпроизвеждащо устройство.**
   Native Windows C++ процесът има `--list-endpoints` (проверка без
   звук) и `--endpoint-id=<точен Windows ID>` (отворен се опитва само
   избраният изход). Electron извиква read-only списъка след избора
   на WAV файлове и показва диалог с **Windows system default**, всички
   открити активни изходи и **Cancel**. Второ потвърждение е необходимо
   преди native аудио старта. Не се променя системният Default Device.
   Изчезнал/неподдържан endpoint води до грешка, а не към таен
   fallback или насочване към непотвърдена конзола.
2. **Hardware Acceptance Lab за 18 Traktor Kontrol модела.**
   `HARDWARE LAB` съдържа `TRAKTOR KONTROL HARDWARE QA`, справка
   по модели, 10 хардуерни тестови категории, ръчно записване
   на наблюдения за USB VID 0x17CC + конкретен PID + firmware,
   локално съхранение и експортиране като JSON.

Моделните профили по подразбиране са **непроверени**. Не добавяме
измислени фабрични HID/NHL адреси и моторни/дисплейни пакети. При
физическите тестове потребителят трябва сам да потвърди реалния
резултат. Записът `pass` е **operator-measured**, никога
`manufacturer-certified` или `independently-verified`.

### 10-те физически acceptance категории

- Идентичност на USB устройството и точна firmware версия.
- HID Play/Cue/SHIFT/Pad вход.
- Jog touch, посока и Scratch latency.
- Физическа LED обратна връзка и цветове.
- Физически дисплей и metadata.
- Моторизирани Jog/Haptic команди.
- Master аудио канали на Windows WASAPI/ASIO.
- Независими Cue/Headphone канали.
- USB disconnect/reconnect и аварийно спиране.
- 30-минутен тест на реално устройство.

Всеки запис има модел, USB VID/PID, firmware, дата, резултат и
описание на наблюдението. Без реално свързана NI HID конзола
интерфейсът **не позволява** вписване на физически тест. Изпитанието
трябва да е на притежавано/оторизирано оборудване. Външна независима
сертификация няма.

## Как да ползваш новия WASAPI избор

1. На Windows отвори **VECTOR DJ Desktop** с включен компилиран
   `vector_wasapi_probe.exe`.
2. От меню File избери **Play 1–4 native WAV decks (WASAPI beta)**.
3. Избери 1–4 съвместими локални WAV файла. Това НЕ ги копира онлайн.
4. От диалога избери конкретния **Traktor Kontrol Audio Output**,
   ако Windows действително го отчита като активен аудио endpoint,
   или системния изход.
5. Прочети предупреждението, намали хардуерния Master и потвърди.

Преди стартиране C++ проверява дали избраният endpoint съществува,
активен е и поддържа точния изискван 48 kHz, stereo float32
WASAPI режим. Няма заобикаляне при неуспешна проверка.

**Важно ограничение:** текущият native mixer извежда **само два
канала stereo Master**. Той НЕ е имплементирал независими
Outputs 3/4 за Cue, ASIO драйвер или разпределение по
четири канала на устройството. Името `Traktor Kontrol S4 MK3` в
диалога не доказва физическа поддръжка на Master/Cue.

### За Windows 11 и Traktor аудио драйверите

Native Instruments документира проблем с ASIO драйверите на S2 MK3
и S4 MK3 след Windows 11 update и препоръчва WASAPI Exclusive
в определени случаи. VECTOR засега използва **WASAPI shared**
за native WAV потока. Наличието на изход не доказва ексклузивно
аудио, съвместим ASIO, независими Cue канали или DVS.

- NI: [Windows 11 S2/S4 MK3 ASIO driver block](https://support.native-instruments.com/support/solutions/articles/69000880969-kontrol-s2-s4-mk3-asio-driver-block-after-windows-11-update)
- NI: [Headphone routing for NI audio interfaces](https://support.native-instruments.com/support/solutions/articles/69000879976-using-a-native-instruments-audio-interface-as-system-audio-output)
- NI: [TRAKTOR Pro output routing settings](https://docs.native-instruments.com/ni-tech-manuals/traktor-pro-manual/en/preferences)

## Как да ползваш QA лабораторията

1. Отвори **MIDI → HARDWARE LAB**.
2. За NI Native HID натисни **Choose NI HID device** и
   одобри устройството и допълнителния Electron permission диалог,
   ако работиш от desktop клиента.
3. В **TRAKTOR KONTROL HARDWARE QA** избери от 18-те модела,
   въведи точен firmware, критерий, резултат и доказателство.
4. Потвърди **Record observed result**. Записът остава само в
   този браузър и може да се експортира като JSON.
5. **Preview virtual LED / display / jog motor** изобразява
   софтуерна симулация на Play/PFL и плоча; не изпраща USB
   HID output, LED/дисплей пакети, моторни команди или аудио.

Не се подменят драйвери, системен Default Audio Output или
командите на фабричния контролер.

### Какво остава блокирано за професионален релийз

**Няма 100% factory NHL/HID профили за всички 18 модела.**
Точните Note/CC и HID report IDs се различават по модел, режим
и firmware. Завършването изисква съвместима правна основа за
документация/протокол, собствено измерване, тестове с физически
контролери и независим review. Доставените Traktor catalog entries
не са доказателство за HID mapping.

**Native LED/дисплей и моторизиран Jog output** също остават
изключени, докато не бъде документиран допустим безопасен output
протокол, неговото спиране и контролът на моторното движение.
Съществуващият MIDI LED feedback е активируем с отделен
изход и ръчно валидиран Note/CC профил; това не е NHL
или HID фабричен LED адрес.

**Cue 3/4 / ASIO / физически soak тестове** не могат да бъдат
маркирани като завършени по синтетични CI резултати.

## Код и проверка

- `native/include/vector_audio/wasapi_backend.hpp`,
  `native/src/wasapi_backend.cpp`, `native/src/wasapi_probe.cpp`:
  реално изброяване и избор на Windows audio endpoint.
- `desktop/native-audio.cjs`, `desktop/main.cjs`:
  защитен Electron диалог, без произволни shell команди.
- `public/ni-hardware-acceptance.js`, `public/controller-hardware-ui.js`:
  QA регистър, отделен модел/firmware/PID, виртуална обратна връзка.
- `tests/wasapi-endpoints.test.mjs`,
  `tests/ni-hardware-qa.test.mjs`:
  synthetic regression и позитивни/негативни сценарии.
- PWA shell `vector-studio-shell-v41-native-audio-qa`,
  Android/iOS статични пакети и Pages manifest.

```sh
node --test apps/vector-dj/tests/wasapi-endpoints.test.mjs \
  apps/vector-dj/tests/ni-hardware-qa.test.mjs
node --test tests/pages-build.test.mjs tests/public-release.test.mjs
node scripts/build-pages.mjs
```

**Нито успешен CI, нито ръчно попълнена QA таблица са физическо
сертифициране на Traktor конзола.** Достатъчни доказателства
се изискват преди активиране на професионален motorized output
и самостоятелно Cue 3/4.
