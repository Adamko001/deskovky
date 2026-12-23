# Deskovky

Regál deskových her ze sbírky **@JakSeRodi** na BoardGameGeek. Data se stahují každý den, web běží zdarma na GitHub Pages.

## Nasazení nové verze
1. V repozitáři `deskovky` klikni na **Add file → Upload files**.
2. Z rozbaleného zipu přetáhni **celé složky** `scripts`, `data`, `icons` a soubory `index.html`, `sw.js`, `manifest.webmanifest`, `README.md`. Složky musí zůstat složkami: přetahuj z počítače, ne z telefonu.
3. **Commit changes**. Za 1–3 minuty je nová verze venku.
4. Z kořene repozitáře smaž staré kopie skriptů: `config.mjs`, `fetch-bgg.mjs`, `news.mjs`, `recs.mjs`, `translate.mjs`, `xml.mjs`, `update.yml`, `download`, `download (1)`. Web je nepoužívá.

Při první aktualizaci se dohledávají rozměry všech krabic, trvá to o 1–2 minuty déle.

Token `BGG_TOKEN` a nastavení Pages zůstávají, jak jsou.

## Co kde je
- `index.html` – celý web
- `scripts/fetch-bgg.mjs` – sbírka, wishlist, rozšíření, partie
- `scripts/look.mjs` – barvy hřbetů a mapa náhledů pro regál (spouští se sám)
- `scripts/sizes.mjs` – skutečné rozměry krabic z BGG (vydání z kolekce, pak české, pak obvyklé); co BGG nezná, je v `scripts/sizes-odhad.json`
- `scripts/logos.json` – kde je na obálce logo hry, podle toho vzniká bok krabice
- `scripts/recs.mjs` – tipy ke koupi, `scripts/news.mjs` – novinka týdne
- `scripts/translate.mjs` – české popisy; zapne se secretem `DEEPL_KEY` (DeepL API Free)
- `scripts/config.mjs` – uživatel BGG, překlady, čeští autoři

Zapsané partie, jména a vlastní rozměry zůstávají v zařízení, kde vznikly. Přenesou se přes **Přehled → Nastavení → Záloha zápisů**.

Data: [BoardGameGeek](https://boardgamegeek.com). Powered by BGG.

Rozměr krabice opravíš v **Přehled → Nastavení → Rozměry krabic**. Platí v daném zařízení; pro všechny ho přepiš v `scripts/sizes-odhad.json` (platí, dokud ho BGG nezná).

## Aplikace pro Android
Aplikace si sbírku stahuje odsud, z GitHub Pages. Když se tu objeví novější `index.html` (vyšší číslo v `<meta name="dk-build">`), převezme si i nový vzhled sama.

Aby ostatní dostali novou verzi aplikace: nahraj APK do kořene repozitáře pod názvem `deskovky.apk` a v `data/app.json` zvyš `verze`. Odkaz ke stažení: https://github.com/Adamko001/deskovky/raw/main/deskovky.apk

## Hlídač cen
`scripts/deals.mjs` se spouští sám na konci `scripts/recs.mjs` a zapisuje `data/deals.json`. Sleduje dobře hodnocené hry, které nejsou ve sbírce, a hry z BGG wishlistu.
Zdroje: BoardGamePrices (nové, evropské e-shopy) a BGG GeekMarket (nové i použité). Citlivost se nastavuje v `scripts/config.mjs` v části `DEALS`.
Prvních 14 dní se obvyklá cena odhaduje ze srovnání obchodů, potom z vlastní historie v `data/prices.json`.
