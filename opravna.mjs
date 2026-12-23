// Uklidí soubory, které se při nahrávání přes web GitHubu ocitly mimo svoje složky.
// Spouští se sama při každé aktualizaci (package.json → postinstall). Díky ní jde nahrávat
// všechno najednou bez složek: co leží v kořeni a patří jinam, to se přesune na své místo.
// Nikdy neukončí aktualizaci chybou.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const KAM = {
  scripts: /^(config|deals|fetch-bgg|look|news|recs|sizes|translate|xml)\.mjs$|^(logos|sizes-odhad)\.json$/,
  "data/fonts": /^(anybody|bangers|cinzel|onest|oxanium)-latin(-ext)?\.woff2$/,
  data: /^(app|look|sizes|popisy|pravidla|deals|prices|taste|candidates|recs|wishlist)\.json$|^atlas\.webp$|^hrbety-\d+\.webp$/,
  icons: /^(apple-touch-icon|icon-192|icon-512|icon-maskable-512|og)\.png$|^favicon\.svg$/,
};
const git = (...a) => execFileSync("git", a, { stdio: ["ignore", "pipe", "pipe"] });
let n = 0;
try {
  for (const f of fs.readdirSync(".")) {
    if (!fs.statSync(f).isFile()) continue;
    const dir = Object.keys(KAM).find((d) => KAM[d].test(f));
    if (!dir) continue;
    try {
      const b = fs.readFileSync(f), to = path.posix.join(dir, f);
      if (!b.length) continue; // prázdný soubor nic nepřepíše
      if (f.endsWith(".json")) JSON.parse(b.toString("utf8")); // poškozená data zůstanou stranou
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(to, b);
      fs.unlinkSync(f);
      try { git("add", "-A", "--", to, f); } catch { /* mimo git stačí samotný přesun */ }
      n++;
    } catch (e) { console.log(`• ${f}: nepřesunuto (${e.message})`); }
  }
} catch (e) { console.log("• Úklid přeskočen:", e.message); }
console.log(n ? `• Na své místo přesunuto ${n} souborů.` : "• Všechny soubory jsou na svém místě.");
