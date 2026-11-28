# Бързо стартиране

## Изисквания

- **Windows 11** или друга платформа с Node.js **20+**, Git и актуален Chrome/Edge. Не всички функции са еднакво достъпни на всеки браузър.
- За desktop пакетиране: Electron зависимостите от корена на репото.
- За native C++ тестове: CMake 3.20+ и C++20 компилатор.
- За `qa:fourdeck`: FFmpeg/FFprobe и четири реални файла (WAV, MP3, FLAC, AIFF).
- REA има **отделни**, по-строги Node изисквания. Виж [REA и Ghidra](REA-and-Ghidra.md).

## Изтегляне

```powershell
git clone https://github.com/biramentv-ux/reverse-en-.git
cd reverse-en-
git submodule update --init -- tools/rea
```

Останалите submodules са независими. Изтегляй ги само когато са ти нужни.

## ORBIT DJ Studio

```powershell
npm.cmd ci --ignore-scripts
npm.cmd start
```

Отвори **http://127.0.0.1:4317**. При Windows може да използваш и `start.cmd`. ORBIT чете/пази данни локално; няма отдалечен потребителски акаунт, който гарантира синхронизация на библиотеката.

## VECTOR DJ Studio

От основната директория:

```powershell
cd apps/vector-dj
npm.cmd ci --ignore-scripts
npm.cmd start
```

Отвори **http://127.0.0.1:4318**. VECTOR има отделен browser origin и хранилище от ORBIT.

За настолен вариант/тестове (от корена на репото, след инсталиране на Electron зависимостите):

```powershell
npm.cmd ci --ignore-scripts
cd apps/vector-dj
npm.cmd run desktop
```

Проверявай `package.json` и `README.md` в съответната директория за последните команди.

## Първи микс

1. Зареди demo loop или импортирай собствено аудио в библиотеката.
2. Избери дек A/B/C/D и натисни Play. Използвай EQ, FILTER, фейдъри и crossfader.
3. Задай BPM/beatgrid; **BEAT SYNC** прави еднократно подравняване. Не разчитай на непрекъснат фазов lock.
4. Използвай cue, loop, sampler и Record mix; спри и запази записа преди излизане.
5. Проверявай Master/Cue изходите, когато свързваш реален хардуер.

## Тестове

```powershell
# ORBIT от корена
npm.cmd test

# VECTOR от apps/vector-dj
npm.cmd test
npm.cmd run qa:native
```

Виж [Тестове и приемане](Testing-and-QA.md) преди да използваш проекта в критична DJ сесия.
