# ORBIT DJ Studio v0.9.0 Beta 1 · Traktor Cockpit

**Дата:** 29 ноември 2026 г. · **Канал:** публична BETA / предварителна версия

Това е първият GitHub Release пакет за публично тестване на независимо разработеното **ORBIT / VECTOR DJ Studio**. Кодът е на базата на успешно интегрирания **Traktor-inspired Cockpit v29**. Версиите на компонентите се различават: **ORBIT package.json 0.9.0**, **VECTOR package.json 0.1.0**, **PWA offline shell v29**. Това НЕ е Native Instruments Traktor или официален Traktor Pro 4 продукт.

## НОВО · интерфейс, изграден по три визуални референции
- Нов професионален, тъмен **Traktor-inspired** workspace: четири дека **A/B/C/D** в подредба 2×2 около централен тесен четириканален mixer.
- 4 горни FX карти (name / ON / Dry/Wet), които **реално променят съществуващите Global FX Units 1–4**, без да създават втори аудио граф. Подробният FX routing и параметрите остават достъпни в основния FX панел.
- Централен **MASTER DECK / track BPM / SYNC ALL / AUTO SYNC** панел, свързан с действителните контроли на VECTOR.
- Вълнови графики на базата на реални амплитудни пикове, нова цветна палитра, cue и позиционни маркери, seek и tempo.
- Бутон **Advanced Controls / Compact Decks** с локално запаметени визуални настройки, без промяна на музикалния транспорт.
- Музикалната библиотека се позиционира непосредствено под дековете в Traktor изглед и се възстановява при смяна на скина, без повторно създаване на DOM редове или загуба на данни.
- Български и английски UI, компактна / сензорна плътност и висок контраст, адаптивно оформление.
- Бутони за достъп до реалните отделни **Stem Stage** и **Pattern Player** модули.

## Налични функции за публично тестване
- 4 истински Web Audio дека, Cue / Hot Cues / Loop / Beatgrid, EQ, фейдъри, crossfader, PFL, запис и локална музикална библиотека.
- 4 Global FX Units с оригинално аудио маршрутизиране, независимо изградени Traktor-inspired и rekordbox-inspired FX, pattern секвенсер, remix / sampler компоненти.
- Отделен **4-Stem Stage** с истински аудио филтри / FX send на всеки стем; разделянето от AI изисква съвместим модел и не е обещано като качество на Native Instruments.
- Два основни визуални стила **Traktor-inspired** и **rekordbox-inspired**, плюс оригиналния ORBIT / VECTOR изглед.
- PWA инсталиране, offline кеш на статичния код, локални данни и контролирани browser permissions.

## Пакети в този Release
1. **`ORBIT-DJ-Studio-v0.9.0-beta.1-Web-PWA.zip`**: статични файлове на публичния сайт + браузърния DJ клиент. Изисква HTTPS или локален HTTP сървър. Не е самостоятелен Windows EXE и не се стартира директно с двойно щракване върху `index.html`.
2. **`VECTOR-DJ-Studio-v0.1.0-Node-Portable.zip`**: оригинален Node.js локален DJ runtime (изисква Node.js >=20). Извлечете и изпълнете `node server.mjs`, след това отворете посочения локален URL.
3. **`VECTOR-DJ-Studio-v0.1.0-Windows-x64-UNSIGNED.zip`**: portable Windows x64 Electron сборка. **Няма Authenticode подпис, инсталатор, автоматичен update или потвърдена Windows хардуерна съвместимост**. Извлечете архива преди стартиране.
4. **`SHA256SUMS.txt`**: SHA-256 суми за публикуваните ZIP пакети.
5. GitHub автоматично предоставя `Source code (zip)` и `Source code (tar.gz)` за tag-а.

**Ако някой от горните ZIP пакети липсва**, не приемайте Release за пълен. Публикуващият workflow изисква всички build/test задачи да са зелени преди създаване на Release.

## Проверки
- Windows, Ubuntu и ORBIT CI: PASS на последното коригиращо PR #31.
- Реален Chromium / PWA acceptance: **38/38**.
- Публичен Vercel HTTPS smoke: **18/18** към verified deployment `c1451f815df4e29aeed97bbdfa862d7c8c5c0940`.
- Release workflow: повторно изпълнява source tests и действителен Chromium acceptance, билдва реални пакети, валидира Windows файловете по SHA-256 и изчислява `SHA256SUMS.txt` преди публикация.
- **Не са сертифицирани** MIDI контролери, DVS timecode, ASIO, CDJ HID, Ableton Link, native hardware routing, iOS / Android на реални устройства или Mac desktop.

## Важно за законността и съвместимостта
ORBIT / VECTOR е **самостоятелна независима реализация**. Интерфейсът е *вдъхновен от* визуалните характеристики на три потребителски скрийншота. Няма включени оригинални Native Instruments графични файлове, шрифтове, DSP алгоритми или лицензирани sample kits. Traktor Pro е търговска марка на Native Instruments. Браузърните функции не означават 100% поведенчески или хардуерен паритет.

**Онлайн beta:** https://orbit-dj-studio.vercel.app/studio/  
**Wiki / ограничения:** https://github.com/biramentv-ux/reverse-en-/blob/main/wiki/Traktor-Cockpit-Design.md  
**Код на интеграцията:** https://github.com/biramentv-ux/reverse-en-/pull/30  
**Стабилизация:** https://github.com/biramentv-ux/reverse-en-/pull/31
