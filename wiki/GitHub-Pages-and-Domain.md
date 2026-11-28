# DyrakArmy.eu и GitHub Pages

## Предвидена структура

| URL | Съдържание |
| --- | --- |
| `https://dyrakarmy.eu/` | Представяне на DyrakArmySTUDIO |
| `https://dyrakarmy.eu/studio/` | Браузърното VECTOR DJ |
| `https://github.com/biramentv-ux/reverse-en-` | Основен изходен код |

Публичният сайт се подготвя в `site/`, копира се чрез `scripts/build-pages.mjs` и се публикува в клон `gh-pages`. `CNAME` е `dyrakarmy.eu`. **Наличен клон не означава активирани DNS, GitHub Pages и HTTPS.**

## GitHub настройки

1. Потвърди собствеността на домейна от [личните Pages настройки](https://github.com/settings/pages).
2. Добави TXT challenge, точно както GitHub го показва, на `_github-pages-challenge-biramentv-ux.dyrakarmy.eu`; след това натисни **Verify**.
3. В [Repository Settings → Pages](https://github.com/biramentv-ux/reverse-en-/settings/pages) избери **Deploy from a branch** → `gh-pages` → `/(root)`.
4. Запази **Custom domain**: `dyrakarmy.eu`.
5. Едва след това насочи DNS и включи HTTPS, когато сертификатът е готов.

## DNS

| Запис | Име | Стойност |
| --- | --- | --- |
| A | @ | `185.199.108.153` |
| A | @ | `185.199.109.153` |
| A | @ | `185.199.110.153` |
| A | @ | `185.199.111.153` |
| CNAME | www | `biramentv-ux.github.io` |

**Пази MX/TXT/SPF/DKIM/DMARC.** Ако на основния домейн има друг сайт, подмяната на A записите ще го пренасочи. Не променяй nameservers без нужда.

## Диагностика

```powershell
node scripts/build-pages.mjs
node --test tests/pages-build.test.mjs
node scripts/check-pages-domain.mjs
```

Диагностиката проверява A/CNAME/TXT и HTTPS съдържание, но публичните DNS данни не доказват дали в GitHub е натиснато **Verify**. CI sync workflow е бил блокиран преди runner стартиране и не е доказан като автоматично работещ.

**Важна граница:** GitHub Pages е статичен хостинг. Не стартира C++ native ASIO, Ghidra, REA агенти или локални LLM.

Подробности: [GitHub Pages BG](https://github.com/biramentv-ux/reverse-en-/blob/main/docs/GITHUB_PAGES_BG.md).
