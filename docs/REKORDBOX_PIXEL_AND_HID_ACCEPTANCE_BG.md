# VECTOR DJ: rekordbox pixel parity and Pioneer DJ / AlphaTheta HID acceptance

## Изпълнени интеграции

- Нов измервателен CLI: scripts/compare-rekordbox-pixels.mjs. Валидира PNG файлове, прави точна RGBA pixel-diff проверка, изчислява MAE, RMS, PSNR и създава червена heatmap на различаващите се пиксели. Използва само Node.js и zlib.
- Нова секция MIDI → HARDWARE LAB → Pioneer DJ / AlphaTheta USB HID READ-ONLY LAB. Потребителят избира собствено устройство с изрично WebHID разрешение. VID филтри 0x2B73 и 0x08E4. Лимит 128 input reports по 64 bytes. Само локален JSON експорт, без автоматично качване.
- Няма HID/PRO DJ LINK output, firmware write, достъп до USB/SD файлове, сканиране на локална мрежа или възпроизвеждане върху конзолата.

## Как да измериш визуалната идентичност

Подготви авторизиран оригинален screenshot на rekordbox и снимка на VECTOR на напълно еднакъв viewport, DPI, браузърен zoom, цветова тема, песни, waveform, cue/FX състояния и шрифтове. Без еднакви кадри проценти на визуално сходство са подвеждащи.

Команда (от корена на проекта):

    node scripts/compare-rekordbox-pixels.mjs --reference original.png --candidate vector.png --report pixel-report.json --diff pixel-heatmap.png

Exit 0 означава точна RGBA pixel идентичност за конкретната двойка PNG; Exit 2 означава различия; Exit 1 означава невалиден вход. По избор --tolerance 1..32 служи само за диагностика и НЕ може да удостовери exactPixelParity. Поддържа неинтерлейснати 8-bit RGB/RGBA/gray PNG до 16M px с CRC проверка. Не са качени оригинални референтни PNG с идентични условия в репото. Следователно не е изчисляван и не се твърди 100% сходство.

## HID тестване

1. Отвори Chrome/Edge на HTTPS или localhost. MIDI → HARDWARE LAB → Pioneer DJ / AlphaTheta USB HID READ-ONLY LAB.
2. С физическо и авторизирано устройство натисни Choose Pioneer DJ / AlphaTheta HID. Browser ще поиска разрешение. Не се иска разрешение при отваряне на страницата.
3. Натисни бутони по устройството и наблюдавай raw hex input bytes. Не са фабрично декодирани mappings. USB HID интерфейс може да липсва, да е зает от драйвер или да се появи само в отделен режим.
4. Използвай Export read-only JSON само след преглед на payload данните. Не се включват самостоятелно serial/path/MAC данни, но суровите bytes могат да съдържат собствена чувствителна информация. Disconnect затваря разрешената сесия.

## Опционално управление на VECTOR чрез измерени HID input bits

Сега има отделна, по подразбиране ИЗКЛЮЧЕНА секция за user-calibrated HID input buttons.
След физическо измерване на report ID, offset и bit-mask можеш да приложиш собствен vector-hid-input-buttons-v1 JSON профил. Той е обвързан с точния VID/PID на избрания USB контролер и разрешава само allowlist от Deck A/B/C/D Play, Cue, Sync, PFL, Key, Loop и Hot Cue 1–16. Максимум 32 бутона, а не фабричен HID mapping.

Примерен шаблон САМО за структура, НЕ съдържа реален фабричен репорт:

    {"format":"vector-hid-input-buttons-v1","version":1,"vendorId":11123,"productId":291,"routes":[{"reportId":1,"byteOffset":0,"mask":4,"activeHigh":true,"target":"deck.a.play"}]}

НЕ използвай демонстрационните числа, освен ако точно твоето устройство не е изпратило и валидирало тези input reports. Hardware Lab изисква допълнително ръчно потвърждение преди Arm, първият входен пакет само калибрира състоянието, повторните press packets не създават ново задействане, Disarm/Disconnect освобождават натиснатите виртуални бутони. Максимум 20 събития/секунда. Това управлява само реални VECTOR software targets, без нито един HID output report или PRO DJ LINK пакет.

Не се поддържат фабричен multi-byte jog, motorized platter, LCD, RGB LED, аналогови регулатори или безконтролно пращане на команди. Физическо устройство е необходимо за проверка на всяка такава карта.

## PRO DJ LINK: ограничение и защита

Официалният rekordbox списък различава LAN/Wi-Fi PRO DJ LINK, Link Export, USB MIDI/HID и USB Export. През 2026 AlphaTheta предупреди за сериозна уязвимост в PRO DJ LINK (8 август) и публикува актуализация (19 ноември). Не стартирай автоматично мрежов обмен, сканиране или достъп до файлове. Преди бъдещо физическо тестване: изолирана мрежа, актуален защитен firmware/софтуер за всеки модел, съгласие на собственика, специфични протоколни спецификации, fail-closed transport, реални USB/LAN acceptance тестове.

Източници:
- https://rekordbox.com/en/support/faq/connecting-to-dj-units/
- https://rekordbox.com/en/support/link/
- https://www.alphatheta.com/en/information/important-notice-security-vulnerability-in-pro-dj-link/
- https://alphatheta.com/en/information/important-notice-update-security-vulnerability-in-pro-dj-link/

## Честен статус

PNG pixel comparator: source-implemented и synthetic-tested, очаква предоставен оригинален screenshot за реална оценка. WebHID read-only и опционална input-button карта: source-implemented и mock-tested, очакват съвместимо физическо устройство, реални report bytes и ръчна калибрация. PRO DJ LINK: няма мрежова интеграция. Сертифицирани Pioneer/AlphaTheta controllers: 0 от 43. Съществуващите DJ decks и MIDI Learn продължават да работят; DNS и други проекти остават без промени.
