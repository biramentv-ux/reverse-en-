# REA + Ghidra и инженерни AI инструменти

## Обхват

Репото включва [REA](https://github.com/morluto/rea) като **Git submodule**, фиксиран на commit `295bdfaf73d4102928bd9043dc5f44d03fda9a86`. Целта е отделен инженерно-аналитичен workflow. **REA не е вграден в работещото DJ приложение** и добавянето на submodule не инсталира Ghidra или AI модела.

## Изтегляне и проверка

От основната папка:

```powershell
git submodule sync -- tools/rea
git submodule update --init -- tools/rea
git -C tools/rea rev-parse HEAD
node scripts/rea-preflight.mjs --json
```

Изходът трябва да сочи очакваната ревизия. Инструментът `rea-preflight.mjs` проверява Node.js, submodule и наличен Ghidra headless executable, но **не доказва**, че MCP bridge е свързан и анализът работи от начало до край.

## Изисквания

Node.js за DJ приложенията е **20+**, но REA при тази ревизия има по-строги изисквания. Следвай `tools/rea/package.json` и `tools/rea/docs/installation.md`. Ако решиш да конфигурираш npm версията, официалната интерактивна команда е:

```powershell
npx rea-agents setup
```

Провери какви файлове и AI клиенти ще променя, преди да потвърдиш. npm пакетът може да е различна версия от фиксирания Git commit.

## Правилна употреба

- Анализ на собствени и разрешени бинарни файлове.
- Генериране на структурирани доклади за функции, импорти, зависимости и поведение.
- Отделяне на анализираното приложение от собствената DJ имплементация.
- Тестови fixtures, компилация и regression тестове на независимо написан код.
- Никакво автоматично публикуване на частен бинарен код, ключове или лицензни материали.

**Свързани документи:** [REA integration](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/REA_INTEGRATION.md), [инструментален каталог](https://github.com/biramentv-ux/reverse-en-/blob/main/tools/catalog.json).
