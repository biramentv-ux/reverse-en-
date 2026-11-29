# VECTOR DJ: Android/iOS мобилен клиент и пряка връзка с desktop

## Какво реално работи (източник, не хардуерна сертификация)

- Пълният наличен **browser DJ интерфейс** е общ: `apps/vector-dj/public/index.html`. Локално импортирани песни, библиотека и Web Audio остават на устройството, което ги е отворило.
- **Мобилен дистанционен контролер** `mobile.html` с A/B/C/D play, cue, 8 hotcue бутона, sync, PFL, tempo, volume, echo, 4-beat loop, loop off, beat jump, crossfader, master, sync leader/sync all и аварийно спиране на browser deck-овете.
- Отвореният desktop browser/Electron прозорец предлага **MOBILE LINK**. Двата клиента обменят WebRTC SDP offer/answer **ръчно**, без signaling/STUN/TURN сървър. ICE е само с локални кандидати; обикновено трябва да са на една Wi-Fi/LAN мрежа и без клиентска изолация.
- WebRTC DataChannel използва вградено DTLS криптиране. И двата екрана показват код, изведен от двата DTLS fingerprint-а. Преди разрешаване на управление човек **трябва да сравни кодовете**, а desktop операторът да отметне `authorize`. Разрешението е временно и изчезва при refresh, disconnect или затваряне.
- Дистанционните заявки са ограничени до малък whitelist. Няма отдалечено стартиране на native WASAPI/ASIO, shell, файлов достъп, запис или изнасяне на музикални файлове; rate limit 24 команди/секунда.
- Android **debug-preview APK** се изгражда чрез `.github/workflows/android-mobile.yml`, с локално вградени assets и `WebViewAssetLoader` secure HTTPS origin. APK е за тестове, не е production подписан, не е Play Store релийз.

## Сдвояване

1. Стартирай desktop приложението или browser DJ на компютъра, зареди законно притежаван тестов аудио файл и отвори **MOBILE LINK**.
2. Натисни **Create offer** и копирай получения текст. SDP съдържа техническа информация за мрежовата сесия: споделяй го само със собствено устройство.
3. Отвори **mobile.html** в HTTPS хоствания `/studio/` пакет на iPhone/Android (или локално инсталирания Android preview APK), постави Offer и натисни **Create answer**.
4. Копирай Answer обратно на компютъра и натисни **Connect mobile answer**.
5. Сравни десетсимволния код на двата екрана **по доверен канал / физически**. Потвърди на телефона, а след това операторът на desktop отметне **authorize**. Едва тогава дистанционните бутони се отключват.
6. След работа натисни Disconnect от едното устройство. Сесиите не се възстановяват автоматично.

Няма отваряне на мрежови портове на desktop, DNS промени, централен сървър, акаунти, QR автоматизация или автоматично откриване на устройства. При блокиран UDP/mDNS път връзката няма да се осъществи. Не публикувай SDP в обществени чатове.

## Mobile build и Android артефакти

```bash
node --test apps/vector-dj/tests/remote-mobile.test.mjs tests/pages-build.test.mjs
node apps/vector-dj/scripts/build-mobile-assets.mjs
gradle --project-dir apps/vector-dj/mobile/android :app:assembleDebug
```

На GitHub Actions след успешен CI изтегли артефакт `vector-android-debug-apk`. Android проектът изисква JDK 17, Android SDK 35, Gradle 8.11.1 и Android Gradle Plugin 8.9.2. APK е debug-подписан от временен CI debug ключ, без доказана идентичност/производствен signing. За действителен публичен release трябват собствен signing key, защитено управление на secrets, версия и тест на физически устройства.

**iPhone/iPad:** ползвай Safari → Share → Add to Home Screen на публикувания HTTPS `/studio/` адрес. iOS IPA/App Store пакет **не** е изграден; за такъв са нужни native iOS проект, Apple signing, review и физическо QA.

## Граници спрямо пълната desktop функционалност

| Възможност | Desktop/browser | Android debug app | iPhone PWA | Remote управлява desktop |
| --- | --- | --- | --- | --- |
| Четири дека, локална библиотека, Web Audio, FX (съществуващ браузърен код) | Има имплементация | Вграден същият уеб код, runtime QA предстои | Същият PWA код, API варират | Тесен whitelist от контроли |
| Play/cue/hotcue/sync/mixer, ограничени FX | Да | Да, ако WebView/аудио API ги поддържа | Да, ако Safari API ги поддържа | Да, за browser engine |
| Native WASAPI/ASIO/HID/DVS физически устройства | Частично / платформа-зависимо | Не | Не | Не |
| Запис/микрофон/многоканален аудио output | Browser API зависим | Няма mic permissions в preview | Safari ограничения | Записът не може да се стартира remotely |
| Автоматичен трансфер на библиотека и аудио към desktop | Не | Не | Не | Не |
| Подписан production native release | Не се потвърждава тук | Не | Няма native IPA | Неприложимо |

**Не твърдим 100% еквивалентност, телефонен аудио streaming или работа през интернет.** Пълната DJ функционалност остава задачa за платформа-специфични интеграции и физически тестове.

Официални Android референции: https://developer.android.com/reference/androidx/webkit/WebViewAssetLoader , https://developer.android.com/build/releases/about-agp
