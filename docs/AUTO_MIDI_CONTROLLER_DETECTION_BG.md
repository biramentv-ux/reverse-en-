# VECTOR DJ: Автоматично разпознаване и възстановяване на MIDI конзоли

## Функционалност

След натискане на **Connect MIDI** и дадено Web MIDI разрешение приложението прочита само наличните входни портове. При включване/изключване `MIDIAccess.onstatechange` обновява списъка. За Traktor и rekordbox/Pioneer DJ/AlphaTheta предлага модел от съществуващите **18 NI + 43 rekordbox-compatible профила**. Съпоставянето е по *име на MIDI порта*, не е фабрично USB VID/PID удостоверяване. Еднотипни устройства са двусмислени и не се пренасочват автоматично.

В MIDI панела има **CONTROLLER AUTO DETECT**. Той показва предложен модел, производител, реално избрания вход, брой научени MIDI назначения и процента от *предложените VECTOR софтуерни targets*. Процентът никога не доказва 100% физическо хардуерно покритие.

### Първа връзка

1. Отвори DJ клиента в съвместим Chromium/Electron браузър и натисни **Connect MIDI**. Браузърът може да поиска разрешение. Никой нов уеб сайт не може да получава MIDI информация без това разрешение.
2. Избери реалния USB MIDI input. При едно налично устройство VECTOR може да го избере автоматично след разрешението. Ако разпознае DDJ или NI контролер с достъпен стандартен MIDI режим, натисни **Start matching Guided MIDI Learn**.
3. Приложението използва оригиналните Traktor / rekordbox-guided layouts, но **не предполага фабрични Note/CC**. Натисни последователно реалните бутони/потенциометри и пропусни контролите, които не са физически налични.
4. След като провериш назначенията при нисък Master, натисни **Trust learned mapping for automatic reconnect** и потвърди. Избраната карта се записва само в локалното браузърно хранилище.
5. При следващо разрешено включване на същия MIDI input, дори port ID да се е сменил, VECTOR може да премести точно тези научени input messages към новия ID. Няма автоматично извикване на аудио функции при самото възстановяване.

### Допълнителен Auto Connect при стартиране

След като има запазена доверена карта, можеш отделно да включиш **Auto-connect trusted controllers on app start**. Това работи **само** когато браузърът вече е предоставил `midi` разрешение с `sysex:false`; при `prompt`/`denied` приложението **не извиква** `requestMIDIAccess` автоматично. С изключена опция първото свързване продължава да е чрез Connect MIDI.

При две еднакво именувани конзоли автоматичното ретаргетиране се блокира до ръчен избор. При откачен или непознат контролер програмата не изпраща SysEx, MIDI Clock, HID output или фиктивни LED команди. Съществуващите mapping профили на други устройства се запазват и има лимит 128 MIDI назначения за целия Web MIDI router.

### Безопасност и възстановяване

- `Restore saved mapping` позволява ръчно възстановяване след предупреждение, ако има съществуващи назначения.
- `Forget trusted mapping` изтрива само правото за автоматично пренасочване, не премахва действащата MIDI карта.
- Изтриването на всички назначения за дадено доверено устройство премахва и автоматичното доверие, за да не се възстанови случайно старата карта.
- Довереният подпис включва нормализирани USB manufacturer и port name; това е удобство, **не криптографски device attestation**, и не трябва да се използва в несигурна USB среда.
- MIDI Learn и автоматичното възстановяване използват съществуващия `MidiRouter`, който валидира target, note/CC, channel, mode, pickup, дублиращи се адреси, ограничение 128, и блокира изпълнението на самото обучаващо съобщение.


## Документиран фабричен MIDI профил: DDJ-FLX4 (нов)

Във `CONTROLLER AUTO DETECT` се появява **Apply documented DDJ-FLX4 MIDI baseline** само когато избраният MIDI вход е идентифициран като DDJ-FLX4. Функцията изисква натискане и изрично потвърждение, **не** активира автоматично доверие и запазва назначенията на други конзоли. При два еднакво именувани входа отказва да приложи профил. При отказ от потвърждението текущите настройки остават непроменени.

Картата съдържа **45 индивидуални маршрута** от таблицата на производителя: два дека с Play, Cue, Sync, Loop IN/OUT, 4-Beat Loop, PFL, осем Hot Cues на дек, двата Tempo, EQ HI/MID/LOW, каналните фейдъри, CFX/Filter, Master, headphone Cue Mix и Crossfader. Картата се валидира атомарно от `MidiRouter`. За 14-битовите CC двата байта (MSB и LSB, номер N и N+32) се изчакват и комбинират без прибързано 7-битово движение. Запазени са Soft Takeover, port isolation и ограничението 128 маршрута.

**Това НЕ е 100% интеграция или физическа сертификация.** Все още липсва професионална обработка на Jog Wheel/touch/scratch, двупосочно RGB/LED/дисплей управление, OEM FX режими и USB аудио интерфейс; функциите на DDJ-FLX4 в други режими (например Sampler, Beat Jump, Shift) също не са изчерпателно преведени към VECTOR. Потребителят следва да провери всички контроли на реалния контролер при нисък Master и със съответния firmware.

Официален източник: [Pioneer DJ DDJ-FLX4 List of MIDI messages v1.0](https://www.pioneerdj.com/-/media/pioneerdj/software-info/controller/ddj-flx4/ddj-flx4_midi_message_list_e1.pdf), страници 1–4. Документираните фабрични MIDI адреси и проверката на софтуерната логика са **различни** от успешен тест на физически DDJ-FLX4.

Основни модули: `apps/vector-dj/public/midi-factory-profiles.js`, `midi-router.js` (CC 14-bit), `midi-auto-ui.js`. Проверка: `node --test apps/vector-dj/tests/midi-factory-profiles.test.mjs`. Обновен е и офлайн shell, включително Android/iOS source packages.

## Ограничения

**Не е възможно да се гарантира 100% автоматичен mapping на всяка конзола само по MIDI port name.** За неподдържан HID/NHL, PRO DJ LINK, jog с висока резолюция, RGB LED или дисплей са необходими лицензирани протоколи и физическо тестване на модела и firmware. Не са добавяни измислени OEM Note/CC адреси. Мобилните WebView/Safari клиенти могат да нямат Web MIDI. Софтуерните цели, за които няма физически бутони, не се броят като реално хардуерно покритие.

## Source и проверка

- `apps/vector-dj/public/midi-auto-detect.js`: идентификация по модели, устойчиво именуване, доверени карти, автоматично ретаргетиране и coverage.
- `apps/vector-dj/public/midi-auto-ui.js`: панел, Guided Learn shortcut, trust/forget, hotplug restore и предварително одобрен startup connect.
- `apps/vector-dj/public/midi-connection.js`: manufacturer/portName в snapshot след Web MIDI permission.
- `apps/vector-dj/public/midi-ui.js`, `midi.css`: интеграция в реалния MIDI панел.
- Офлайн PWA shell 137 файла, service-worker `vector-studio-shell-v39`, Android и iOS bundle.

```
node --test apps/vector-dj/tests/midi-auto-detect.test.mjs apps/vector-dj/tests/midi-auto-ui.test.mjs
node --test apps/vector-dj/tests/midi-ui.test.mjs apps/vector-dj/tests/midi.test.mjs
node scripts/build-pages.mjs
```

Официални технически източници: [W3C Web MIDI](https://www.w3.org/TR/webmidi/), [MDN MIDIAccess statechange](https://developer.mozilla.org/en-US/docs/Web/API/MIDIAccess/statechange_event), [rekordbox 7 MIDI LEARN](https://cdn.rekordbox.com/files/20241203210623/rekordbox7.0.5_midi_learn_operation_guide_EN.pdf).

Няма промени по DNS, произволно сканиране на USB/локална мрежа или автоматични изходящи MIDI команди.

### MIDI Clock — възстановяване при грешка

VECTOR прекратява активния scheduler и опитва да изпрати MIDI Stop при грешка в първия clock pulse или при неуспешно изчистване на опашката при смяна на темпото. След неуспешен старт не създава нито pulse scheduler, нито SYNC MASTER follow timer; потребителят може да опита отново след възстановяване на устройството. Това е проверено със синтетични портове, а не с физически измервания на синхронизация или latency.
