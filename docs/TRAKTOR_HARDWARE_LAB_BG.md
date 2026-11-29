# VECTOR DJ: Traktor LED feedback, HID diagnostics and device acceptance

## Точно реализирано

Към съществуващите 18 Traktor mapping layout пакета е добавен **HARDWARE LAB · LED FEEDBACK + READ-ONLY HID** в MIDI панела.

### LED feedback: реален MIDI OUT, само с изрично разрешение

- Използва вече изрично оторизиран Web MIDI вход и **избран от потребителя MIDI изход**; няма автоматично захващане на всички изходи.
- Командите са само обикновени 3-байтови **MIDI Note On (0x9n)** или **CC (0xBn)**. Няма SysEx, NRPN, LED HID или фърмуерни пакети.
- Бутонът **Generate candidate LED routes** взема физически научените Note/CC/channel стойности само за избрания MIDI вход и само за software targets със състояние: Play, PFL, Key Lock, ограничен брой Loop и FX toggle контроли. Не гадае фабричните NI LED адреси.
- Генерираният `vector-midi-led-v1` JSON е само кандидат и трябва да се **провери/редактира** според реалния контролер. Може да се експортира и да се редактира ръчно.
- **Enable LED feedback** изисква ръчен избор на физически MIDI output, валиден профил и допълнително потвърждение за изпращане. Без тези действия **няма изходящи LED MIDI команди**.
- Изходът е ограничен до **64 съобщения в секунда**, максимум **12 на тик**, и изпраща само при промяна на истински `aria-pressed` статус. При прекъсване, спиране или скриване на прозореца софтуерът прекратява обратната връзка; при нормално спиране опитва да изключи само LED адресите, които сам е включил.
- LED output, използван активно от MIDI Clock, не може да се включи едновременно в LED режим. Не се променят ASIO, DVS или нативните аудио драйвери.

**Опасност:** фабричните адреси за LED и входен MIDI Note/CC може да се различават. Изходящ Note/CC към погрешен порт може да задейства синтезатор или друго устройство. Тествай с изключен звук и без свързана PA система. Няма стандартен Plug & Play LED профил за всяка NI конзола.

### HID: разрешена диагностика, без неразрешено управление

- **Choose NI HID device** извиква WebHID `requestDevice({filters:[{vendorId:0x17cc}]})` единствено след клик от потребителя. Няма автоматична заявка при зареждане.
- Взема **до 128 входни отчета**, максимум 64 байта от отчет, в паметта на страницата. Данните са видими в панела и може ръчно да се експортират локално като `vector-ni-hid-capture.json`.
- Не изпраща `sendReport`, `sendFeatureReport`, MIDI към устройството, screen/jog/LED изход или фърмуерни команди. Не декодира на сляпо HID битове като „Play“, „Cue“ или „jog touch“. Не изпраща данни в облак.
- WebHID се поддържа само от част от десктоп Chromium браузърите. На iPhone/Safari и Android WebView очаквай липсваща поддръжка, но браузърният DJ интерфейс остава достъпен.

### S4 MK3 и нативен HID

Native Instruments потвърждава, че **S4 MK3 не може да бъде използван като обикновен MIDI контролер**. Наличието на USB HID интерфейс не е достатъчно за работещ jog motor, screens, LED animations или factory mapping. За това са нужни разрешени и независимо валидирани protocol bindings, режим на работа и реален хардуер. USB vendor ID `0x17cc`, а от community Mixxx профил S4 MK3 има product ID `0x1720`. Това е **диагностична референция**, не валидиран NI OEM HID драйвер.

Официална NI поддръжка:
- https://www.native-instruments.com/products/traktor-kontrol-s4
- https://support.native-instruments.com/support/solutions/articles/69000880031-native-instruments-switching-your-controller-to-midi-mode
- Спецификация на Web MIDI: https://www.w3.org/TR/webmidi/
- WebHID: https://developer.mozilla.org/en-US/docs/Web/API/HID/requestDevice
- Независима изходна референция за S4 MK3 ID: https://sources.debian.org/src/mixxx/2.5.0%2Bdfsg-3/res/controllers/Traktor%20Kontrol%20S4%20MK3.hid.xml

## Хардуерна QA матрица

`docs/TRAKTOR_HARDWARE_ACCEPTANCE.json` проследява всички 18 профила. В момента **всички са `UNTESTED`**, без фалшиви отметки. Промяна в „verified“ изисква:

1. Физически контролер, модел, хардуерна и firmware версия, OS и audio/MIDI конфигурация.
2. За всеки ключов бутон: получен реален MIDI/HID адрес, press/release и тест на всички банки, Shift, Hot Cues и контекстни режими.
3. Физически LED/feedback тест: on/off, различни MIDI банки, загуба на връзка, restart, busy/overload, rate-limit и няма нежелани MIDI събития.
4. При HID: доказана семантика на input report битовете за модела и версията; отделен audit на всички outbound report IDs/bytes; най-напред тестов стенд, без live аудио.
5. На Windows и macOS: проверка на хардуерно включване/изключване, latency, ASIO/CoreAudio routing, USB reset и повторно свързване. Без успели acceptance протоколи **няма production „plug & play“ статус**.

## Локални автоматизирани тестове

```bash
node --test apps/vector-dj/tests/controller-hardware.test.mjs apps/vector-dj/tests/controller-hardware-ui.test.mjs apps/vector-dj/tests/midi-ui.test.mjs
node --test tests/pages-build.test.mjs
```

Тези тестове използват **синтетични MIDI/HID портове**, което проверява валидиране, съобщения и управление на разрешенията, но **не замества** физическия QA протокол.

Действителен резултат: работещ код за opt-in MIDI OUT и read-only WebHID inspection, не заводски сертифицирана съвместимост или произволни native HID outputs.
