# 🌐 Публична бета, версии и публикуване

## Проверен публичен адрес

- **Уеб DJ клиент:** https://orbit-dj-studio.vercel.app/studio/
- **Начална страница:** https://orbit-dj-studio.vercel.app/
- **GitHub source:** https://github.com/biramentv-ux/reverse-en-

Публичният сайт е хостван в отделния Vercel проект `orbit-dj-studio`. `dyrakarmy.eu` е отделен домейн и **не бива** да се приема за активен, докато DNS, собственост, HTTPS и GitHub Pages не бъдат проверени независимо.

## Версии, проверени към 29.11.2026

| Компонент | Състояние |
|---|---|
| **v26** EXPORT / EDIT / VIDEO / LIGHTING | PR #26 merged; актуализирана основа на онлайн бета |
| **v27** Български + English | PR #27 merged; Vercel production `READY`; HTTPS 18/18 |
| **v28** Studio Pro дизайн | PR #28 merged в `main`, Chromium и Windows/Ubuntu CI зелени |
| **v28 в production** | **Не е потвърдено** към последната проверка: Vercel върна `HTTP 402 api-deployments-free-per-day` |

**Важна разлика:** обединен код в `main` **не означава автоматично** нова версия на публичния сайт. За v28 е нужен успешен Vercel deployment на потвърдения commit `b91c7306a2ddf07dd25d3e012661a15961c79b52` и независима публична HTTPS проверка.

## Проверка след ново публикуване

От корена на проекта:

```powershell
node --test tests/pages-build.test.mjs tests/public-release.test.mjs
node scripts/build-pages.mjs
node scripts/check-public-release.mjs https://orbit-dj-studio.vercel.app/ --provider=vercel
```

Тестът трябва да потвърди анонимен HTTPS достъп, коректни JS/CSS MIME типове, PWA manifest/service worker, необходимите заглавки и недостъпни вътрешни ресурси.

**PWA:** `v28` включва 113 строго разрешени статични ресурса. Това не означава синхронизиране или качване на потребителска музика. Библиотеката е локална за браузъра и origin-а.

## Реални ограничения

- Няма доказана native ASIO, CDJ HID, DVS timecode или сертифицирано хардуерно маршрутизиране.
- Няма оригинални лицензирани NI/AlphaTheta DSP реализации.
- HTDemucs ONNX inference изисква съвместим модел, предоставен от потребителя, и не е удостоверено NI RX-quality stem separation.
- Beatport и други абонаментни услуги нямат фиктивна авторизация.
- Отделните платформи Android/iOS се нуждаят от физическо приемане. Публичният PWA не е APK/IPA.

**Подробности:** [документ за Vercel/Pages deployment](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/PUBLIC_BETA_DEPLOY_BG.md) · [Studio Pro v28](Studio-Pro-and-Localization.md) · [Тестове](Testing-and-QA.md).

[[Начало|Home]] · [[Публикуване на Wiki|Wiki-Publishing]]
