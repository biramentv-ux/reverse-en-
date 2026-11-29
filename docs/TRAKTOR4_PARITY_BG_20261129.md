# VECTOR DJ × Traktor Pro 4: функционална матрица (29 ноември 2026 г.)

Този документ различава реализирания изходен код от удостоверената съвместимост. VECTOR е **независим продукт**, без използване на NI изходен код, оригинални комплекти семпли, лога, собственически DSP или неподкрепени претенции за официална съвместимост.

## Официални източници

- [Traktor Pro 4 Product / Compare](https://www.native-instruments.com/products/traktor-pro/): до 4 дека, 43 Deck FX, 4 FX Units, 9 Mixer FX, 4 Pattern Player units, 17 sound kits, Remix Decks, Flexible Beatgrids, Stems, Ozone Maximizer, DVS.
- [Traktor Overview](https://docs.native-instruments.com/ni-tech-manuals/traktor-pro-manual/en/traktor-overview): FX Single/Group/Pattern Player режими, clock sync, volume/pitch/decay, sample/kit selection, deck assignment.
- [Advanced Tutorials](https://docs.native-instruments.com/ni-tech-manuals/traktor-pro-manual/en/advanced-usage-tutorials): step editing, beatgrid, Pattern Player.
- [Effect Reference](https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/effect-reference.html): описания за независими реализации.

## Какво е добавено: оригинален VECTOR Pattern Player

- **4 независими аудио единици × 16 редактируеми стъпки** с Play/Stop, BPM и настройка на ритъм.
- 3 **оригинални** аудио комплекта, 9 синтезирани ударни звука: kick, snare, clap, closed/open hat, tom, rim, shaker, cowbell. Не са 17-те лицензирани NI kits.
- Volume, Pitch от -12 до +12 полутона, Decay, избор на A/B/C/D deck и собствени pattern presets.
- Web Audio scheduling: 100 ms lookahead, обновяван през 25 ms. Ако избраният master deck възпроизвежда песен с beatgrid, се използват текущият BPM и фазата му; иначе работи ръчен BPM 40–300. Няма гаранция за Traktor-identical phase lock.
- Реалният звуков маршрут е през channel level / фейдър / crossfader и отделен PFL headphone send. Няма допълнителен master bypass.
- Настройките се валидират и съхраняват в browser localStorage; предвидено е безопасно спиране при Space, pagehide и background.
- Service Worker кешът v14 включва JS/CSS модулите, **но не кешира импортнати аудиофайлове**.

### Известни ограничения

Няма лицензирани NI звукови китове, native FX Unit Pattern mode-switch, официално Pattern Player ducking, NI Traktor preset import/export, точен continuous clock sync при tempo drift, Ableton Link, MIDI Clock и hardware validation. Browser throttling и буферната латентност не позволяват гаранция за безупречна работа при всеки драйвер или скрит таб.

## Матрица с приоритети

| Официална функция Traktor Pro 4 | VECTOR DJ код | Остава за независимо проверен паритет |
|---|---|---|
| Четири Track Decks, Loop, Hot Cues, Sync | Съществуващ browser engine | контролер, устойчива latency, real-device QA |
| 43 Deck FX и 9 Mixer FX | Оригинални approximations, част от имената исторически | звук 1:1 не е постиган; повече измервания |
| 4 Global FX Units + маршрутизиране | Работещ изходен код | hardware verification и USB controller mapping |
| Pattern Player (4 units) | **Добавен 4 × 16-step синтезатор** | 17 original kits, ducking, Pattern FX mode parity |
| EQ (4 models) и Filter (3 models) | Basic low/mid/high/filter | независими модели и QA |
| Stems и iZotope RX separation | Частичен four-stem stage, опционален ONNX | качество, бързодействие, NI RX лицензи |
| Flexible Beatgrids | Частично grid/dynamic regions | automated complex tempo analysis |
| Remix Decks / Remix Sets | 4-slot sampler | multi-cell Remix deck 4×16 и import/export |
| Flux, Reverse и Scratch | Частични transport контроли | независима slip/flux функция и reverse |
| Playlist Favorites / Smart Playlists | Crates, favorite, history и филтри | persistent smart-rule engine |
| Preview Deck | **Нов независим browser Preview Deck към headphone/PFL** | физически split/dual interface, latency и UI QA |
| Ozone Maximizer | Master limiter | оригинален loudness maximizer и измерен true peak |
| DVS / CDJ HID | Липсват потвърдени хардуерни тестове | timecode, phono, интерфейси и протоколи |
| External MIDI Clock / Ableton Link | MIDI learn + вътрешен tempo sync | протоколи и съвместимост |
| Beatport и streaming | Няма лицензирана интеграция | правни/технически ограничения |
| Windows, macOS, Linux | Electron и browser код | production installers и QA |
| iOS/Android | PWA source | реални мобилни тестове |

## Release gates

1. Unit/integration тестове на Windows и Linux, включително аудиомаршрути, стабилен pattern clock и задължителен stop.
2. Реален Chromium тест: четири дека, Pattern Player UI, съхранени настройки и измерен audio output чрез OfflineAudioContext.
3. Офлайн PWA тест, без user media в кеша.
4. Продължителен тест с физически DJ контролер, отделен Master/Cue интерфейс, 60 минути без dropouts.
5. Никога не твърдим 100% еквивалентност без независимо съпоставяне и физически измервания.

## Втори етап: независим Preview Deck

- Независим Preview AudioBufferSourceNode, transport Play/Pause/Stop/Seek и volume; **само към PFL/CueBus**, без master/recordBus връзка. Зареждането/слушането не заменя песните, транспортите, FX или sync на A–D.
- Локални аудиофайлове и собствените demo tracks; XML записи без свързан audio файл не могат да се възпроизвеждат. Съществуващите browser permissions и codec support продължават да важат.
- Пълният preview изисква split cable или два audio outputs в браузъра. При стандартен stereo master режим Preview съзнателно не е на master.
- Валидация на sample position и volume, защита срещу асинхронно остарели load заявки и Stop при затваряне на страницата. Звукът не се пази в Service Worker, а новите модули са в offline PWA shell v15.
- Node тестове за route/PFL, source voice, seek, липсващ XML audio и UI. Chromium acceptance проверява четири непроменени live дека плюс независими OfflineAudioContext рендери: силен headphone сигнал и нулев master сигнал.
- **Не се твърди** Native Instruments Preview Deck DSP или проверена работа с реален hardware cue interface.
