# Windows 11, инсталатори и версии

## ORBIT

Коренът съдържа Electron проектиране и `npm run desktop` / `npm run pack:win` (виж [README](https://github.com/biramentv-ux/reverse-en-/blob/main/README.md)). Проверявай текущите dependencies, Electron версия и конкретен build manifest преди използване.

## VECTOR

VECTOR предлага portable Windows x64 пакет чрез Electron:

```powershell
# Първо инсталирай зависимостите от корена на репото
npm.cmd ci --ignore-scripts
cd apps/vector-dj
npm.cmd test
npm.cmd run pack:win
```

`pack:win` изпълнява Node тестове преди пакетиране и създава папка с `VECTOR DJ Studio.exe` и `build-manifest.json`.

**Този portable пакет не е готов инсталатор, не е цифрово подписан и няма доказан безопасен автоматичен update/rollback процес.**

## Проверка на целостта

```powershell
npm.cmd run qa:windows-integrity -- --package "D:\Builds\VECTOR DJ Studio-win32-x64" --manifest "D:\Builds\build-manifest.json"
```

Проверката сравнява всеки файл по SHA-256 с manifest, открива липсващи/добавени/променени файлове и небезопасни пътища. **SHA-256 не е Authenticode подпис.**

## Планирани release изисквания

1. Чиста Windows 11 виртуална/реална машина, без зависимости от dev средата.
2. Инсталатор с коректни пътища, премахване, логове и настройки за достъп.
3. Authenticode подпис с валиден сертификат; при нужда проверка с `Get-AuthenticodeSignature`.
4. Актуализация с проверен provenance и атомарен rollback.
5. Миграция на IndexedDB / user profile данните и възстановяване след срив.
6. Нативни аудиодрайвери и real-hardware acceptance.

Преди да изтегляш release, провери [Releases](https://github.com/biramentv-ux/reverse-en-/releases). Не бъркай development build с продукционна версия.
