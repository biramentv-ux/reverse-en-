# MIDI, HID, jog, scratch и DVS

## MIDI реализация

В ORBIT и VECTOR има поддръжка за MIDI mapping, Learn, relative encoders, soft takeover и запазване/обмен на mapping. Тя разчита на наличните функции на браузъра и permissions. **Синтетичните MIDI тестове не удостоверяват съвместимост с конкретен физически контролер.**

Преди реална DJ употреба провери:

1. Избраният браузър предлага Web MIDI и има разрешение за устройството.
2. Контролерът се появява като MIDI input/output.
3. Play/Pause, cue, фейдъри, jog, encoder-и, pitch bend и LED feedback дават очакваните събития.
4. Няма двусмислени mapping-и; проверени са hot-plug, unplug/replug и сценариите при загуба на устройство.
5. Промяна на настройка не води до неволен скок на фейдър или силен сигнал.

## Списък на потвърдените устройства

**Няма публикуван независим acceptance резултат** за конкретни модели. Не обозначавай модел като „поддържан“, преди да се запишат производител, модел, VID/PID, firmware версия, операционна система, драйвер, сценарии и резултати.

| Производител/модел | Firmware | Windows драйвер | Jog / LED / reconnect | Статус |
| --- | --- | --- | --- | --- |
| Предстои реален тест | — | — | — | NOT VERIFIED |

## HID, scratch и DVS/timecode

Generic MIDI mapping **не означава** пълна HID поддръжка или високоточен scratch engine. За DVS трябва оторизиран timecode decoder, съвместима аудио карта и реално калибриране. Не заобикаляй DRM и не използвай чужди защитени timecode формати без разрешение.

Код: `apps/vector-dj/public/midi-router.js`, `midi-ui.js`, `midi-connection.js`. Допълнително: [MIDI](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/MIDI.md) и [професионалните критерии](Roadmap.md).
