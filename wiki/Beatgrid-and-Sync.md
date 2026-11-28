# Beatgrid, dynamic tempo и sync

## Модел

Beatgrid определя **BPM**, времеви anchor (начало на удара) и при поддържани формати допълнителни tempo markers. Позициите на cue и loop се отнасят до аудиофайла, а не до FPS на интерфейса.

**BEAT SYNC** подравнява съществуващия follower спрямо избрания leader по темпо и фаза **еднократно**. Продължителният режим `FOLLOW` следи определени маркерни промени, но има ограничения и може да спре при seek, loop, keylock, недопустими темпа или разминаване на фаза.

## Работа с beatgrid

1. Провери дали автоматично предложеният BPM действително е правилен.
2. При нужда въведи BPM ръчно и позиционирай `SET BEAT 1`.
3. Коригирай anchor; редакцията може да изключи предишен loop, чиито граници вече не съвпадат.
4. Задай `SYNC LEADER`; при поддържан сценарий активирай `BEAT SYNC`.
5. Ако промениш tempo/seek/loop/keylock, **провери фазата отново**. Не разчитай на автоматично вечен phase lock.

## Ограничения и приемане

- Динамичен beatgrid е частично поддържан; външните Rekordbox XML tempo markers не винаги са изпълними в runtime.
- KEY използва AudioWorklet и има preroll/latency; при някои конфигурации изисква **48 kHz** AudioContext.
- За production continuous sync трябва sample-clock scheduler при tempo ramps, seek, loop, leader switch, keylock и непрекъсната фаза.
- Целевият p99 beat deviation до 2 ms в acceptance плана е **цел**, не постигнато измерване.

Код: `apps/vector-dj/public/beatgrid.js`, `sync-schedule.js`, `engine.js`. Тестове: `apps/vector-dj/tests/sync-schedule.test.mjs`. Виж [професионалните критерии](https://github.com/biramentv-ux/reverse-en-/blob/main/apps/vector-dj/docs/PRO_ACCEPTANCE_GATES_BG.md).

## SYNC ALL — общ бъдещ аудио часовник

Бутонът **SYNC ALL** подравнява до три заредени follower дека спрямо един playing leader. Планът се проверява **преди** преместване на аудиото; дековете се планират за **един и същ бъдещ AudioContext sample-clock момент**. При съвместими grid/transport състояния се активира и `FOLLOW`, в противен случай остава само еднократно beat alignment. Keylock, loops и seek все още **не гарантират непрекъсната синхронизация**. Това е реална функционална стъпка, но не постигнато пълно continuous-sync приемане. [Отчет](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/WEB_IMPLEMENTATION_2026-11-29_BG.md).

## Адаптивен AUTO SYNC

Опционалният **AUTO SYNC** пресмята отклонение на beat phase и playback rate на всеки ~250 ms. При drift над 20 ms или промяна на темпото извиква атомарно `SYNC ALL` коригиране след предварителна проверка. След keylock/loop/seek корекцията **може да извърши аудио seek**, затова това не е преминало безшевен continuous-sync acceptance. Подробности: [AI + sync + soak](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/AI_STEMS_SYNC_SOAK_BG.md).
