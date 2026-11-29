# 🎛️ Професионален интерфейс, теми и български език

**ORBIT / VECTOR DJ Studio** разполага със самостоятелен четиридеков интерфейс за Chrome, Edge и съвместими PWA браузъри. Дизайнът ползва ергономични принципи, познати от Traktor Pro 4, rekordbox 7 и Serato DJ Pro. **Не копира** чужди лога, графични активи или собственически аудио алгоритми.

## Studio Pro визуална система v28

| Работна зона | Функции |
|---|---|
| **Deck A / B / C / D** | Отделен акцентен цвят, waveform, BPM, elapsed/remaining, Cue, Loop, Play, Sync, индикатор за темпо |
| **Waveform overview** | Четири самостоятелни ленти с фиксиран маркер на текущата позиция; избор на цветова палитра, zoom и предупреждение за края |
| **Mixer** | Четири реални канала, EQ, нива, master, слушалки/PFL, crossfader, LEFT/RIGHT/THRU |
| **Музикална библиотека** | Търсене, филтри по BPM/тоналност, плейлисти, локално внесени файлове, компактна таблица с песни |
| **FX и допълнителни панели** | Групирани контролни секции, повече контраст и по-ясна обратна връзка |
| **Адаптивен интерфейс** | Подредби за широки, средни и тесни екрани |

### Режими на плътност и контраст

Отвори настройките на работното пространство и избери **DENSITY**:

- **Studio**: стандартна работна плътност;
- **Compact**: повече песни и контроли на един екран;
- **Touch**: увеличени бутони и интерактивни зони;
- **High Contrast**: повишен контраст и по-видими активни елементи.

Настройките се запомнят **само в текущия браузър** под ключ `orbit.studio.visual.v1`. Смяната на изглед не презарежда песните и не изменя аудио графа или състоянието на Cue/Loop/MIDI.

**Изходен код:** [studio-pro.css](https://github.com/biramentv-ux/reverse-en-/blob/main/apps/vector-dj/public/studio-pro.css) · [studio-pro-design.js](https://github.com/biramentv-ux/reverse-en-/blob/main/apps/vector-dj/public/studio-pro-design.js) · [пълно техническо описание](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/ORBIT_STUDIO_PRO_VISUAL_SYSTEM_BG.md).

## 🇧🇬 Български езиков пакет v27

В горната лента избери **Language / Език → Български** или **English**.

- Първоначалният език следва настройката на браузъра (напр. `bg-BG`), освен ако вече е избран ръчно.
- Изборът се запазва в `localStorage` под `orbit.ui.language.v1`.
- Преводите обхващат основните декове, миксер, MIDI, FX, Stem, библиотека, EXPORT, EDIT, VIDEO, LIGHTING и вграденото DJ ръководство.
- Музикалните заглавия, изпълнителите, имената на файловете и потребителските метаданни **не се превеждат**.
- Непреведените динамични съобщения остават на английски. Не е удостоверено абсолютно 100% покритие.

**Код:** [i18n-bg.js](https://github.com/biramentv-ux/reverse-en-/blob/main/apps/vector-dj/public/i18n-bg.js) · [i18n.js](https://github.com/biramentv-ux/reverse-en-/blob/main/apps/vector-dj/public/i18n.js) · [документация](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/ORBIT_BG_LANGUAGE_PACK.md).

## QA

Автоматизираните проверки валидират настройките за Studio/Compact/Touch, контраста, превключване BG↔EN, PWA ресурси и че текстовете на песните и позицията на дека не се променят.

- [PR #27: български пакет](https://github.com/biramentv-ux/reverse-en-/pull/27)
- [PR #28: Studio Pro визуален редизайн](https://github.com/biramentv-ux/reverse-en-/pull/28)
- [Windows/Ubuntu test run за v28](https://github.com/biramentv-ux/reverse-en-/actions/runs/46229017224)
- [Chromium acceptance за v28](https://github.com/biramentv-ux/reverse-en-/actions/runs/46229017233)

**Важно:** зелен Chromium CI не е физическа проверка на iOS/Android, DVS, CDJ, HID, ASIO или дисплей в клубни условия. Виж [Тестове и QA](Testing-and-QA.md).

[[Начало|Home]] · [[Публична бета|Public-Beta-and-Releases]] · [[Пътна карта|Roadmap]]
