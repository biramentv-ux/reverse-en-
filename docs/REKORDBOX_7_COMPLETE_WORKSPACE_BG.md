# VECTOR DJ · rekordbox 7-inspired Complete Performance Workspace

**Обхват:** реален визуален UI слой, използващ текущите DSP / Web Audio декове, оригиналната библиотека, MIDI, FX и локалния аудио енджин. Дизайнът е самостоятелна реализация за VECTOR DJ, а **не** копие на AlphaTheta графики, лого, икони, сорс код, сервизни API или проприетарна аудио обработка.

## Източник на визията

Сверено с официалните описания на rekordbox 7:

- [Rekordbox 7 – Style](https://rekordbox.com/en/feature/style/): 2/4 дека, вертикални/хоризонтални waveform изгледи.
- [Rekordbox 7 – Overview](https://rekordbox.com/en/feature/overview/): DJ performance, библиотека, waveform и preparation.
- [Pioneer DJ – Introducing rekordbox 7](https://www.pioneerdj.com/en/news/2024/introducing-rekordbox-ver-7/): тъмен, синьо-акцентиран интерфейс с визуална организация, Dark/Light принципи.

Сходна е *структурата* (навигация, deck/mixer/browser плотност, FX и waveform), но не е обещана **100% pixel-perfect идентичност**. За такава оценка са нужни лицензирани скрийншотове с еднаква резолюция, идентично заредени песни и човешки визуален преглед.

## Реализирани изгледи

Новият `/studio/index.html` включва `rekordbox-seven.js` и `rekordbox-seven.css`. Избери **WORKSPACE → STYLE → rekordbox-inspired 7**. Настройката за другите потребителски теми не се изтрива.

| Layout | Визуална реализация | Поведение на аудио енджина |
| --- | --- | --- |
| 4 DECK · HORIZONTAL | Четири реални декови панела, четири реални waveform overview ленти, централен 4-канален миксер, долен browser | Оригиналният |
| 4 DECK · VERTICAL | 4 read-only вертикални waveform mirrors от текущите audio canvases + 4 действителни дека | Оригиналният, seek през оригиналните контроли |
| 2 DECK · HORIZONTAL | A/B с акцент, C/D по-компактни, но все още достъпни | Оригиналният, C/D не се заглушават |
| 2 DECK · VERTICAL | Две основни вертикални waveform ленти; останалите дека остават активни | Оригиналният |
| FULL BROWSER | Търсене и библиотека на преден план, компактни четири дека и миксер | Оригиналният |

Режим **PERFORMANCE** е за live микс. **EXPORT / PREPARE** превключва съществуващата настройка на локалната библиотека; **не** заявява истински rekordbox USB Export, CDJ device unlock, PRO DJ LINK или CloudDirectPlay.

## Действащи контроли

- **PLAY/CUE/SYNC/LOOP/HOT CUE/FX**: съществуващите реални DOM елементи на четирите дека.
- **Waveform**: четирите `#orbit-overview` canvas-а показват **реалните декодирани пикове**, а изборът на цветове управлява съществуващото `#orbit-wave-colors`. Не се зарежда фиктивен waveform от снимка. Върху вертикалния изглед waveform огледалата са **read-only**; seek се прави в действащия deck.
- **Live deck status**: показва реално прочетени title, BPM и Play/Ready/Empty състояния. Навигация до Deck A/B/C/D **не** стартира или спира аудио.
- **BEAT FX**: отваря действителния `#global-fx-units` DSP интерфейс, без нов FX енджин.
- **SAMPLER**: отваря съществуващите аудио падове.
- **MIDI MAP**: отваря реалния MIDI диалог и разгръща вече добавената библиотека от **43 Pioneer DJ/AlphaTheta/rekordbox-compatible профила**; не иска MIDI позволения без действие на потребителя.
- **Track inspector**: показва само реални metadata полета на избран ред (BPM/key/duration/genre/source). LOAD A/B/C/D препращат към оригиналните `.load-button[data-deck]` в избрания ред, без дублирана библиотека.
- **COMPактно/COMFORTABLE**: настройка за размера на реалните колони и редове.
- Настройките се пазят локално в `vector.rb7.workspace.v1`, валидират се спрямо allowlist. Няма сървърна библиотека или изнасяне на музика.

## Платформи

| Клиент | Интеграция | Ограничения |
| --- | --- | --- |
| Chromium PWA | Общ `/studio/` runtime + офлайн cache | Web MIDI зависи от браузъра/разрешенията |
| Windows Electron | Същият `public/index.html` + native backend при наличен | Проверен build не замества физически ASIO/HID тестове |
| macOS/Linux Electron | Същият shared desktop UI | Подписването и физически native аудио тестове са отделни gates |
| Android | WebViewAssetLoader offline bundle + същия UI | Web MIDI/USB не е обещано, debug APK не е Play Store release |
| iPhone/iPad | Safari/PWA + native Xcode WKWebView source offline bundle | Не е подписан IPA, няма нативен MIDI/HID/ASIO сертификат |
| Мобилен remote `mobile.html` | Запазва собствената 4-deck touch тема и разрешените WebRTC actions | Няма пълен desktop аудио енджин във remote страницата |

При switch към **Traktor**, **ORBIT Pro** или **VECTOR Original**, новият skin е скрит. Старите настройки не се изтриват.

## Тестове

```bash
node --test apps/vector-dj/tests/rekordbox-seven.test.mjs
node --test apps/vector-dj/tests/rekordbox-reference.test.mjs
node --test tests/pages-build.test.mjs
node scripts/build-pages.mjs
node apps/vector-dj/scripts/build-mobile-assets.mjs
node apps/vector-dj/scripts/build-ios-assets.mjs
```

Браузърният acceptance тест проверява петте layout-а в действителен Chromium и прави реални PNG снимки за **1536×864** и **390×844**. Артефактите са `reference-rekordbox7-*.png` и отчет `browser-acceptance.json`. Това е проверка на **реален код и DOM**, не свидетелство за точна визуална идентичност с rekordbox.

Новите файлове увеличават офлайн shell-а от 133 на **135** ресурса, Service Worker `vector-studio-shell-v38`. Музиката, потребителските данни и драйверите не се кешират. Не се променят DNS записи или други проекти.
