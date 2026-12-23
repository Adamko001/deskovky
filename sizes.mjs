// Skutečné rozměry krabic z BGG → data/sizes.json   { id: [výška, šířka, hloubka v cm, 1 = změřeno | 0 = odhad] }
// 1) vydání, které máš u hry vybrané v kolekci  2) české vydání  3) obvyklá velikost ostatních vydání  4) odhad ze sizes-odhad.json
import fs from "node:fs/promises";
import { parseXML } from "./xml.mjs";
import * as CFG from "./config.mjs";

const USER = (process.env.BGG_USER || CFG.BGG_USER).trim();
const TOKEN = (process.env.BGG_TOKEN || "").trim();
const API = process.env.BGG_API || "https://boardgamegeek.com/xmlapi2";
const PAUSE = +(process.env.PAUSE ?? 2500);
const log = (...a) => console.log("•", ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const val = (x) => parseFloat(x?.value ?? x) || 0;
const parse = (x) => parseXML(x, ["item", "link", "name", "rank"]);
const read = async (f, d) => { try { return JSON.parse(await fs.readFile(f, "utf8")); } catch { return d; } };

async function get(url) {
  for (let a = 1; a <= 8; a++) {
    const res = await fetch(url, { headers: { ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}), "User-Agent": "Deskovky/3.0" } }).catch(() => null);
    if (res?.status === 200) return res.text();
    if (res && [401, 403].includes(res.status)) throw new Error(`BGG odmítl přístup (${res.status})`);
    await sleep(Math.min(PAUSE * 2 * a, 30000));
  }
  throw new Error("BGG neodpovídá");
}

// BGG udává palce v libovolném pořadí: nejmenší číslo je hloubka, zbytek se natočí podle obálky
export function toBox(v, ratio) {
  const cm = [v?.width, v?.length, v?.depth].map((x) => val(x) * 2.54).sort((a, b) => a - b);
  if (cm.some((x) => !x) || cm[0] < 0.8 || cm[0] > 35 || cm[2] < 6 || cm[2] > 75) return null;
  const [d, s, l] = cm.map((x) => Math.round(x * 10) / 10);
  return ratio > 1.05 ? [s, l, d] : [l, s, d];
}
// z více vydání to, které má prostřední objem a sedí tvarem k obálce
export function pick(list, ratio) {
  const b = list.map((v) => toBox(v, ratio)).filter(Boolean).filter((x) => Math.abs(x[1] / x[0] - ratio) < 0.2 || ratio === 0);
  b.sort((x, y) => x[0] * x[1] * x[2] - y[0] * y[1] * y[2]);
  return b[Math.floor((b.length - 1) / 2)] || null;
}
const isCz = (v) => arr(v.link).some((l) => l.type === "language" && l.value === "Czech");

export async function buildSizes() {
  const { games } = await read("data/games.json", { games: [] });
  const look = (await read("data/look.json", { g: {} })).g, est = await read("scripts/sizes-odhad.json", {});
  const out = await read("data/sizes.json", {}), meta = await read("data/sizes-kdy.json", {});
  for (const g of games) if (!out[g.id] && est[g.id]) out[g.id] = [...est[g.id], 0];
  const ratio = (id) => look[id]?.r || 1;
  if (TOKEN || process.env.BGG_API) try {
    // vydání vybraná přímo v kolekci mají přednost
    const col = parse(await get(`${API}/collection?username=${encodeURIComponent(USER)}&own=1&version=1&excludesubtype=boardgameexpansion`));
    const mine = new Set();
    for (const it of arr(col.items?.item)) {
      const b = toBox(arr(it.version?.item)[0], ratio(it.objectid));
      if (b) { out[it.objectid] = [...b, 1]; mine.add(+it.objectid); }
    }
    const MONTH = 30 * 864e5;
    const todo = games.filter((g) => !mine.has(g.id) && !(Date.now() - (meta[g.id] || 0) < MONTH)).map((g) => g.id);
    log(`Rozměry: ${mine.size} podle vydání v kolekci, ${todo.length} k dohledání`);
    for (let i = 0; i < todo.length; i += 10) {
      await sleep(PAUSE);
      const doc = parse(await get(`${API}/thing?id=${todo.slice(i, i + 10).join(",")}&versions=1`));
      for (const it of arr(doc.items?.item)) {
        const v = arr(it.versions?.item), r = ratio(it.id), b = pick(v.filter(isCz), r) || pick(v, r);
        if (b) out[it.id] = [...b, 1];
        meta[it.id] = Date.now();
      }
      await fs.writeFile("data/sizes-kdy.json", JSON.stringify(meta));
    }
  } catch (e) { log(`Rozměry z BGG se teď nepovedly (${e.message}), zůstávají poslední známé.`); }
  await fs.writeFile("data/sizes.json", JSON.stringify(out));
  const n = games.filter((g) => out[g.id]?.[3]).length;
  log(`Rozměry: ${n} skutečných, ${games.length - n} odhadnutých.`);
}
if (import.meta.url === `file://${process.argv[1]}`) await buildSizes();
