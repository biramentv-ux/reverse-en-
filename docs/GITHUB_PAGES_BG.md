# DyrakArmySTUDIO — GitHub Pages / dyrakarmy.eu

This project publishes a **static public web edition** at `https://dyrakarmy.eu/`, with VECTOR DJ at `https://dyrakarmy.eu/studio/`. The private/local reverse-engineering agents, REA/Ghidra, native ASIO/WASAPI code, signed installers and Windows background services **cannot run on GitHub Pages**. Do not label the browser app as the completed professional desktop release.

## Repository layout

- `site/`: DyrakArmySTUDIO landing page, design, metadata and SEO.
- `apps/vector-dj/public/`: existing VECTOR DJ browser engine and UI.
- `scripts/build-pages.mjs`: deterministic, Node-only static publisher. Only the landing page and required runtime assets are copied. No backends, build secrets, Electron entrypoints or QA HTML are published.
- `gh-pages`: prebuilt Pages branch, with landing `index.html`, `studio/index.html`, `CNAME` and `.nojekyll` at its root. This is the recommended publishing source while repository runners are unavailable.

## Enable publishing once

1. Open https://github.com/biramentv-ux/reverse-en-/settings/pages
2. Under **Build and deployment**, select **Deploy from a branch**, choose **gh-pages**, folder **/(root)**, and save.
3. Under **Custom domain**, enter **dyrakarmy.eu**, save and enable **Enforce HTTPS** as soon as GitHub completes its certificate checks. Verify ownership of the domain in GitHub account Pages settings before changing DNS.
4. Only **after** GitHub has accepted the custom domain, update the domain registrar/DNS provider:
   - `A @ 185.199.108.153`
   - `A @ 185.199.109.153`
   - `A @ 185.199.110.153`
   - `A @ 185.199.111.153`
   - `CNAME www biramentv-ux.github.io`
   - IPv6 `AAAA` records are optional; see https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site
5. Preserve existing MX/TXT records, SPF, DKIM and other non-web services. **Changing apex A records may replace an existing website.** Do not change nameservers merely for GitHub Pages, and do not use a wildcard CNAME.
6. Check `https://dyrakarmy.eu/`, `https://www.dyrakarmy.eu/` and `https://dyrakarmy.eu/studio/` after DNS/HTTPS issuance. DNS propagation can take up to 24 h.

### Important

A `CNAME` file alone does **not** activate Pages or change a domain DNS. We cannot verify the DNS state from this environment or modify the registrar through the available tools. Never claim the site is live until the settings, DNS, TLS and URLs have been tested.

## Build locally

Node.js 20+:

```powershell
node scripts/build-pages.mjs
node --test tests/pages-build.test.mjs
```

This creates `_site/`. Do not commit `_site/` to `main`. The current `gh-pages` branch is a deployable snapshot; updating `main` does **not** automatically update `gh-pages`. Until CI runners are restored, rebuild and publish explicitly or keep the branch updated with the GitHub integration. Never force-push `main`.

The browser edition uses HTTPS Web Audio, IndexedDB and (where supported) Web MIDI. Music remains locally stored in the browser profile, subject to browser storage limits. No native ASIO, installed Ghidra or local AI agent is hosted or executed on Pages.

## References

- https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
- https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site


## Актуална проверка за активиране на домейна

Добавен е независим диагностичен инструмент. След `git pull` стартирайте от корена на репото:

```powershell
node scripts/check-pages-domain.mjs
node --test tests/pages-domain.test.mjs
```

Той проверява DNS `A` за основния домейн, `CNAME` за `www`, наличието на персоналния `TXT` challenge и HTTPS съдържанието на трите публични страници. Проверяващият скрипт не изменя DNS и не използва GitHub секрети.

**Верификация на собствеността**: отворете https://github.com/settings/pages под акаунта `biramentv-ux` и изберете Add a domain → `dyrakarmy.eu`. GitHub предоставя уникална стойност за TXT адрес `_github-pages-challenge-biramentv-ux.dyrakarmy.eu`. Тази стойност НЕ е фиксирана предварително: копирайте точно показаното от GitHub, публикувайте TXT при DNS доставчика, а после натиснете Verify в GitHub. Запазете TXT записа. Публичното наличие на TXT не доказва, че е натиснато Verify.

**GitHub Pages настройки**: https://github.com/biramentv-ux/reverse-en-/settings/pages → Deploy from a branch → `gh-pages` → `/(root)`; после Custom domain: `dyrakarmy.eu`, Save; след издаване на TLS сертификата активирайте Enforce HTTPS.

**GitHub Actions блокер**: последният разгледан sync workflow https://github.com/biramentv-ux/reverse-en-/actions/runs/46197069327 има `runner_id=0`, празно име на runner и 0 steps. Той е прекъснат преди изпълнение на кода. Проверете пояснението в самия workflow, Settings → Actions → General, акаунт Settings → Billing and licensing (Usage/Budgets) и евентуално GitHub status. Причината не може да се установи само от резултата на API. Публикуването от `gh-pages` остава наличната алтернатива, докато runners не работят.

**Ограничения:** нямаме достъп до DNS акаунта или до GitHub account-level Pages settings през текущата GitHub интеграция. Реални TLS и DNS проверки от тази среда не се изпълниха, затова не се твърди, че сайтът е live.

## Актуален CI статус (2026-11-29)

[GitHub Actions #46200257970](https://github.com/biramentv-ux/reverse-en-/actions/runs/46200257970) приключи **SUCCESS** за трите ORBIT/VECTOR тестови задачи, а GitHub Pages sync workflow вече изгражда успешно `gh-pages`. Предишният блокер с неизпълнени runner jobs е отстранен. Въпреки това GitHub API продължава да връща `has_pages=false`; изходният клон е готов, но публичният сайт **не е удостоверен като live**. За активиране на GitHub Pages и custom domain следвай горните ръчни стъпки.
