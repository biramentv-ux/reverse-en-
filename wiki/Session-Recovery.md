# Възстановяване на DJ сесия

## Какво прави

VECTOR DJ записва периодични **локални метаданни** за четирите дека и миксера. При следващо отваряне бутонът **RESTORE SET** дава възможност за изрично възстановяване на предишна сесия.

Снимката включва ID на песните, позиция, tempo/rate, keylock, PFL, loop и стойности на EQ/FX, Master/Cue и routing. Съхраняват се основен и резервен snapshot, със schema validation.

**След възстановяване дековете остават спрени. Няма autoplay.**

## Как да го използваш

1. Зареди свои песни и коригирай настройките.
2. Изчакай около 5 секунди, за да се запише моментното състояние.
3. Рестартирай същия browser origin/profile.
4. Провери, че звукът не се стартира сам, и натисни **RESTORE SET**.
5. Прегледай дековете, missing tracks, loop и cue настройки, преди да пуснеш микса.

## Не се възстановяват

- Изтрити или преместени аудиофайлове и IndexedDB данни.
- Незапазен звук от активна сесия на MediaRecorder.
- Физически audio/MIDI устройства, драйвери, permissions.
- Временното състояние на sampler, stems, DVS и пълния sync controller.
- Последните секунди при внезапна загуба на захранването.

Session recovery **не е full-library backup** и не прехвърля автоматично данни между `localhost`, Electron и GitHub Pages.

Източник: [SESSION_RECOVERY.md](https://github.com/biramentv-ux/reverse-en-/blob/main/apps/vector-dj/docs/SESSION_RECOVERY.md) и `apps/vector-dj/public/session-recovery.js`.
