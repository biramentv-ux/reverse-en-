# VECTOR DJ: универсален четиридеков референтен дизайн

**Източник:** изображението, предоставено в разговора на 29.11.2026 г. Визуалната композиция е еталон за нова, самостоятелна VECTOR тема. Това **не е** вграден screenshot, нито копие на Native Instruments графични активи или лого.

## Интегрирани клиенти

| Платформа | Използвано приложение | Референтен изглед |
| --- | --- | --- |
| Windows desktop | Съществуващ Electron shell, същият `public/index.html` | Да, общ CSS/JS |
| macOS / Linux desktop | Съществуващ Electron shell, същият runtime | Да, визуално; подписан инсталатор е отделен release gate |
| Windows/macOS/Linux web | Chromium/PWA с `/studio/index.html` | Да |
| Android | WebViewAssetLoader, вграден `studio/index.html` и `studio/mobile.html` | Да, shared web UI и remote skin; APK е debug preview |
| iPhone / iPad | Safari PWA `/studio/index.html` или `/studio/mobile.html` | Да, responsive CSS; **не** native IPA и Web MIDI/WebHID не е гарантиран |
| Desktop-link mobile remote | `/studio/mobile.html` | Да, сходна тема за **наличните** WebRTC команди, не пълна десктоп функционалност |

Няма промени по DNS, аудио DSP, MIDI/HID разрешения, файлове, DVS, ASIO, запис на звук или peer протокола. Действащият DJ skin избор от localStorage се запазва. **На нови профили** референтната `traktor` тема е началният избор.

## Как изглежда

- **Горен ред:** навигация Library / Mix / FX / Sampler / Recorder, компактна status/header лента. Recorder само насочва към съществуващия бутон, **не стартира запис**.
- **Четири синхронни overview waveform ленти A/B/C/D:** използва вече съществуващите `#orbit-overview` canvas елементи, рисуващи **реалната** waveform от заредената композиция, и действителните seek входове. Цветовете следват синьо/оранжево/циан/червено. Празните декове показват празна лента, а не нарисувана песен.
- **Deck cards A/B/C/D:** реалните канали, Play, Cue, Sync, Loop, 16 Hot Cues, tempo, key, PFL и FX. Промените са предимно CSS.
- **Mixer:** действителните 4 EQ/filter канала и volume/crossfader на програмата. FX ribbon от съществуващия Traktor-inspired cockpit препраща към реалните FX възли.
- **Library:** съществуващите Sidebar, track table, search, import, playlists и crate логика; добавен е десен **Track inspector**, който чете **само реалните локални редове**. Копира реалните Load A/B/C/D събития, а не симулира зареждане.
- **Responsive:** desktop layout над 1200px, 2 колони за таблет, вертикални 4 дека за тясно mobile viewport. За мобилния контролер има същите цветове на дековете, без фалшиви визуализации на аудиото или скрити API функции.

## Важни ограничения

Идентичност „100% пиксел по пиксел“ с официален **TRAKTOR Pro 4** не се твърди: макетът е визуална референция, а VECTOR DJ няма лицензирани NI пиксели, шрифтове, икони, устройства и аудио код. Степен на сходство се оценява с **визуално сравнение**, реални записи от браузър/desktop при широчини 1536, 1280, 1024, 768, 390px и физическо тестване за всяка платформа. Автоматичните тестове удостоверяват DOM wiring, не „100% clone“.

### Повторно включване на предишна тема

В настройките `STYLE` избери `ORBIT Pro`, `VECTOR Original` или `rekordbox-inspired` и интерфейсът се връща към предишния вариант. Реалната библиотека и дековете остават същите. Избиране на `4-deck Reference · Traktor-inspired` възстановява новия изглед. Настройката се запомня локално.

## QA

```bash
node --test apps/vector-dj/tests/traktor-reference.test.mjs
node --test tests/pages-build.test.mjs
node scripts/build-pages.mjs
node apps/vector-dj/scripts/build-mobile-assets.mjs
```

Източници: `apps/vector-dj/public/traktor-reference.css`, `traktor-reference.js`, `orbit-pro.js`, `rekordbox-workspace.js`, `mobile.html`.

За нови файлове всички базови web/Android PWA механизми използват **131** статични офлайн файла и cache version `vector-studio-shell-v36`. Не се кешира потребителска музика.
