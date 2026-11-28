# Архитектура

## Отделни работни процеси

**ORBIT** и **VECTOR** са самостоятелни приложения. Не са един и същ executable с две теми. Общата идея е local-first DJ среда; реализациите и storage origins са различни.

```text
Потребител / UI
      │
      ├── ORBIT web UI ── Web Audio engine ── Master / Cue / Recorder
      │
      └── VECTOR web UI ─ Web Audio engine ── Master / Cue / Recorder
                  │                 │
                  │                 ├── Web Audio / worklets / keylock
                  ├── IndexedDB    ├── beatgrid / FX / sampler
                  ├── Rekordbox XML└── MIDI mapping
                  └── Session Recovery (localStorage)
```

**Настолна обвивка:** Electron зарежда локален HTTP сървър и Web Audio среда. Electron не означава автоматично нативен ASIO драйвер.

**Нативен аудио компонент:** `apps/vector-dj/native` съдържа C++20 SPSC ring buffer и deterministic offline backend. Този модул **не е свързан** с реалния аудио граф и не извежда звук през WASAPI/ASIO.

**Инструменти за разработка:** REA/Ghidra, ILSpy, BAM, GRASSMARLIN и emissary са външни инструменти/подмодули. Те не се стартират с DJ приложението и не трябва да се излагат към публичния GitHub Pages сайт.

## Основни инженерни решения

- За beat sync използвай **AudioContext clock**, не CSS анимация или `setInterval` за планиране на аудио старт.
- За библиотеката използвай локално съхранение и транзакции; отделяй аудиофайловете от метаданните на сесията.
- За Master/Cue запази ясна аудио маршрутизация; split-cable и отделни устройства имат различни ограничения.
- За надеждност поддържай fail-closed резултати при неизвестен кодек/хеш/аудио устройство.
- За професионални резултати разделяй тестови симулации от измервания с реална звукова карта.

## Изходни документи

- [ADR-001: аудио часовник и тактова мрежа](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/ARCHITECTURE.md)
- [VECTOR професионални acceptance критерии](https://github.com/biramentv-ux/reverse-en-/blob/main/apps/vector-dj/docs/PRO_ACCEPTANCE_GATES_BG.md)
- [Native audio foundation](https://github.com/biramentv-ux/reverse-en-/blob/main/apps/vector-dj/native/README.md)
