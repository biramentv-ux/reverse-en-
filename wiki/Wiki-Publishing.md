# Публикуване на документацията в истинската GitHub Wiki

## Защо папката wiki/ не е разделът Wiki

GitHub Wiki е **отделно Git хранилище**, не папка в `main`. Markdown файловете в `wiki/` са поддържан източник, който може да се импортира и проверява като код. Сайтът `dyrakarmy.eu` е **отделна GitHub Pages публикация**, не заменя Wiki.

Към момента на създаване на тази документация API на GitHub връщаше `has_wiki: false` и `private: true`. Функцията Wiki трябва да бъде разрешена от собственик на репото, ако GitHub планът я предлага за частни хранилища. **Не променяй privacy на проекта автоматично.**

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
