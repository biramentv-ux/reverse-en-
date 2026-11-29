# VECTOR DJ — Traktor Pro 4 effect reference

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
