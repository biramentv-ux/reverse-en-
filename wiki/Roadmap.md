# Пътна карта и професионални критерии

Планираният обхват се оценява по **готови функции и доказателства**, не по лозунг „100%“ без тестове.

| Етап | Основен резултат | Текущо състояние |
| --- | --- | --- |
| 1. Стабилна Web DJ основа | Четири дека, EQ/FX, sampler, cue, basic beatgrid | Частична софтуерна реализация |
| 2. Библиотека и надеждност | Rekordbox XML, backup/restore, recovery, error handling | Частична реализация; липсват пълни real-data migration тестове |
| 3. Real-time audio | 60 минути без dropout, независим master/cue, измерен drift | QA runner и C++ offline основа; физическо приемане липсва |
| 4. Precision sync | 4-deck continuous sync с dynamic tempo, loop, seek, keylock | Частично, неподдържани крайни случаи |
| 5. Hardware | Именувани контролери, HID, jog/scratch, DVS/timecode | MIDI основа; физически тестове липсват |
| 6. AI / Stems | Лицензирани models, VRAM/performance, измерено качество | Няма завършена доказана реализация |
| 7. Windows продукт | Installer, signing, update/rollback, чист Windows 11 | Portable package и integrity tool; няма сертифициран installer |
| 8. Engineering AI | REA/Ghidra интеграция и повторяем анализ | Submodule + preflight; full bridge не е доказан |

## Приемателни показатели (цели)

- 60 минути с четири реални песни/формата и пълен запис + съпътстващ хардуерен loopback.
- 48 kHz, 256-frame buffer; p95 input/output round-trip до 12 ms при поддържан хардуер.
- 0 потвърдени xruns/dropouts при реално изпитване.
- Beatgrid p99 onset deviation до 2 ms за изрично поддържаните сценарии.
- Пълни функционални приемателни тестове и стабилни Windows/MSI/MSIX/NSIS release процедури.

Това са **планирани прагове**, не исторически резултати от физически изпитвания.

Подробен регистър: [VECTOR QA acceptance](https://github.com/biramentv-ux/reverse-en-/blob/main/apps/vector-dj/docs/PRO_ACCEPTANCE_GATES_BG.md). Планирана работа: [Issue #1](https://github.com/biramentv-ux/reverse-en-/issues/1). Сайт и DNS: [Issue #2](https://github.com/biramentv-ux/reverse-en-/issues/2).
