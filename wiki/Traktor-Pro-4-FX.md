# VECTOR DJ — Traktor Pro 4 effect reference

> **Актуализация на пълния каталог (2026-11-29):** [Продуктовата таблица на Native Instruments](https://www.native-instruments.com/products/traktor-pro/) изрично показва **43 Available Effects + 9 Mixer/Channel Effects**. [Онлайн Effect Reference](https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/effect-reference.html) описва подробно само **31 Deck FX**. VECTOR вече има **43 selectable Deck FX + 9 Mixer FX**, но **12-те допълнителни** са реконструирани чрез [NI статия за Filter:92](https://www.native-instruments.com/blogs/blog/how-to-use-mix-effects-with-traktor) и [исторически списък от Traktor MIDI mapping community](https://maps.djtechtools.com/mappings/8878), както и [Macro FX описания от DJ TechTools](https://techtools.zendesk.com/hc/en-us/articles/202165534-NEW-MACRO-FX). Те са **кандидати за съответствие, не е потвърдена еднаквост с FX selector на актуалния Traktor Pro 4**. Това са самостоятелни VECTOR DSP approximations, не NI sound-identical реализации.

VECTOR DJ вече включва съпоставителен каталог от **31 Deck FX и 9 Mixer FX позиции** с оригинални **Web Audio / AudioWorklet** DSP реализации, използваеми в Chrome/Edge/PWA на четири дека. Това НЕ са копирани Native Instruments DSP алгоритми, пресети или запазена марка VECTOR/NI партньорство.

## Бърза употреба

1. Отвори `VECTOR DJ` в браузър. При всеки дек разгъни `TRAKTOR PRO 4 EFFECT REFERENCE`.
2. Избери `SINGLE` или `GROUP (3 FX)`. Избери едно от **31** документирани имена, постави ON и нагласи DRY/WET и трите параметъра.
3. `GROUP` активира три последователни процесора, независими един от друг. При `SINGLE` FX2 и FX3 са изключени.
4. Избери един от **9 Mixer FX** (вкл. Filter), активирай ON и Amount. Наличен е `BYPASS ALL FX`.
5. FX chain е част от реалния master/cue път и влиза в master записите. Новите FX разполагат с MIDI mapping targets.

## Пълна матрица и ограничения

[31 Deck FX + 9 Mixer FX: алгоритъм, параметри и приемане](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/TRAKTOR_PRO_4_FX_MATRIX_BG.md)

**Официални източници:**
- [Native Instruments: Effect Reference](https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/effect-reference.html)
- [Native Instruments: Mixer FX](https://docs.native-instruments.com/online-guides/traktor-pro-manual/en/basic-usage-tutorials.html)

## Реално измерване

- [Chromium acceptance #46205191112](https://github.com/biramentv-ux/reverse-en-/actions/runs/46205191112): **15/15 PASS**, включително избор на **всички 31+9** и рендериран звуков изход с измерена разлика в 11 FX групи.
- Unit тестовете използват mock AudioContext за 31 Deck FX, 9 Mixer FX, Group FX и AudioWorklet за буферните ефекти.
- Буферни FX като Beatmasher, Reverse Grain и Transpose Stretch ползват AudioWorklet и поддържащи го браузъри.

**Не е идентична звукова емулация:** оригиналният Traktor Freeze, всички второстепенни бутони, оригиналните 20 патерна, точните аналогови модели и четирите глобални Insert / Send / Post-Fader FX units не са реализирани като 100% функционален паритет. Няма реално проведен дълъг аудио тест с физически контролер.

## Допълнителни 12 historical FX candidates

Filter:92, Wormhole, LaserSlicer, GranuPhase, Bass-o-Matic, PolarWind, EventHorizon, Zzzurp, FlightTest, Strrretch (Slow), Strrretch (Fast), DarkMatter. Във VECTOR има реален оригинален DSP за всеки, но точната идентичност с текущия Traktor Pro 4 selector остава отворена. [Детайли и източници](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/TRAKTOR_PRO_4_FX_MATRIX_BG.md).

## Четири GLOBAL FX Units

Отвори `FOUR CHANNELS → GLOBAL FX UNITS 1–4`, избери FX, SINGLE/GROUP, маршрутизиране **INSERT**, **POST-FADER** или **INTERNAL AUX SEND** (не е NI външният Send) и включи A/B/C/D. FX configs се пазят в локален storage и в full library backup, а MIDI targets са готови за Learn. [Техническа матрица и browser QA](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/FOUR_GLOBAL_FX_UNITS_BG.md).

## A/B FX звуково сравнение

[Инструмент за референтни WAV записи и точни PCM16 измервания](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/FX_AUDIO_REFERENCE_QA_BG.md). Нужни са два разрешени PCM16 WAV файла със същия audio input и конфигурация. Инструментът не прикрива gain difference и връща exit code 2 когато не е установен точен sample parity.
