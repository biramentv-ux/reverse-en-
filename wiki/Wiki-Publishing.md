# Публикуване на документацията в истинската GitHub Wiki

## Защо папката wiki/ не е разделът Wiki

GitHub Wiki е **отделно Git хранилище**, не папка в `main`. Markdown файловете в `wiki/` са поддържан източник, който може да се импортира и проверява като код. Сайтът `dyrakarmy.eu` е **отделна GitHub Pages публикация**, не заменя Wiki.

При първоначалната проверка GitHub връщаше `has_wiki: false` и `private: true`. **При последната проверка API вече връща `has_wiki: true` и `private: false`**. Тази промяна не е направена от инструментите за документация. Наличието на `has_wiki: true` не потвърждава, че Markdown страниците от `wiki/` са публикувани в отделното Wiki Git хранилище. Ако настройките са променени отново, актуалният статус в Settings има предимство.

## Първоначална активация

1. Отвори [Settings → General](https://github.com/biramentv-ux/reverse-en-/settings), секция **Features**.
2. Включи **Wikis**, ако е достъпно. Ако не е налично за частно репо, провери GitHub плана или избери документация в `wiki/` без публична Wiki.
3. Отвори [Wiki](https://github.com/biramentv-ux/reverse-en-/wiki), създай начална `Home` страница, запази. Това инициализира wiki Git хранилището.
4. На компютър с Git и разрешен достъп клонирай отделното Wiki repo:

```powershell
git clone https://github.com/biramentv-ux/reverse-en-.wiki.git
```

5. Копирай `wiki/*.md` от основното repo **в корена** на новото `reverse-en-.wiki` и изпълни:

```powershell
cd reverse-en-.wiki
git add --all
git commit -m "docs: publish Bulgarian DyrakArmySTUDIO wiki"
git push
```

Използвай **нормална Git автентикация**, а не токен, записан във файл или команда. Не използвай `--force`. При съществуваща Wiki първо прегледай промени и не изтривай чужди страници.

## Проверка

- Отвори [Wiki Home](https://github.com/biramentv-ux/reverse-en-/wiki).
- Прегледай `_Sidebar.md`, вътрешните връзки и примерните команди на Windows.
- Увери се, че статусите остават актуални; Wiki не трябва да обявява ASIO, DVS, stems или 100% functional parity без доказателства.
- При следващи промени първо обновявай `wiki/`, после синхронизирай отделното Wiki repo.

Официална документация: [Adding or editing wiki pages](https://docs.github.com/en/communities/documenting-your-project-with-wikis/adding-or-editing-wiki-pages).


## Публикуване с GitHub Actions, без локален терминал

В `.github/workflows/publish-wiki.yml` е добавено **ръчно** публикуване. По подразбиране то е **Dry run** и не качва нищо.

1. При първоначално празна Wiki отвори **[създай първа страница](https://github.com/biramentv-ux/reverse-en-/wiki/_new)**, озаглави я `Home`, постави началния текст от [източника `wiki/Home.md`](https://github.com/biramentv-ux/reverse-en-/blob/main/wiki/Home.md) и натисни **Save Page**. Това създава отделното `.wiki.git` хранилище.
2. Отвори **[Actions → Publish DyrakArmySTUDIO Wiki](https://github.com/biramentv-ux/reverse-en-/actions/workflows/publish-wiki.yml)** → **Run workflow**, клон `main`, и остави `dry_run: true`. Прегледай резюмето на подготвените промени.
3. След проверка изпълни отново с **`dry_run: false`**. Скриптът копира единствено Markdown страниците от `wiki/`, комитва и изпълнява обикновен `git push` към съществуващата Wiki.
4. Отвори **[публичната Wiki](https://github.com/biramentv-ux/reverse-en-/wiki)** и провери `Home`, `_Sidebar`, вътрешните връзки и имената.

**Граници:** не се изтриват външни Wiki страници, не се използва force push и няма автоматично публикуване при всеки commit. Workflow изисква успешна Git автентикация към `.wiki.git` с предоставения `GITHUB_TOKEN` и може да бъде блокиран от права/политики. При неуспех използвай локалния `scripts/publish-wiki.ps1` с нормална Git автентикация или настрой разрешенията на Wiki; не добавяй PAT в репото. Този раздел описва пътя за публикуване, **не твърди**, че отделната Wiki вече е синхронизирана.

## По-бърза безопасна синхронизация

След като GitHub Wiki е включена и е създадена начална `Home` страница, от основното репо на Windows изпълни:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/publish-wiki.ps1 -DryRun
powershell -ExecutionPolicy Bypass -File scripts/publish-wiki.ps1
```

Скриптът клонира съществуващата GitHub Wiki във временна директория, копира само `wiki/*.md`, показва промените и публикува с обикновен `git push`. Не изтрива други Wiki страници, не използва force-push и не записва токени в кода. Нужна е Git автентикация с права за запис. **Тази команда не е изпълнявана на отдалечената Windows машина**, която в момента е офлайн.
