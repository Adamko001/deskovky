// Hlídač cen: dobře hodnocené hry, které nemáte, a zrovna jsou výrazně levnější než obvykle → data/deals.json
// Zdroje: BoardGamePrices (nové, srovnání evropských e-shopů) a BGG GeekMarket (nové i použité od hráčů). Obojí oficiální API.
import fs from "node:fs/promises";
import { parseXML } from "./xml.mjs";
import * as CFG from "./config.mjs";

const TOKEN = (process.env.BGG_TOKEN || "").trim();
const BGG = process.env.BGG_API || "https://boardgamegeek.com/xmlapi2";
const BGP = process.env.BGP_API || "https://boardgameprices.co.uk/api/info";
const CNB = process.env.CNB_API || "https://www.cnb.cz/cs/financni-trhy/devizovy-trh/kurzy-devizoveho-trhu/kurzy-devizoveho-trhu/denni_kurz.txt";
const PAUSE = +(process.env.PAUSE ?? 2500);
const SITE = "https://adamko001.github.io/deskovky/";
const C = { minRating: 7.2, minVotes: 800, newDrop: 0.2, usedDrop: 0.35, minSave: 120, keep: 40, ...(CFG.DEALS || {}) };

const log = (...a) => console.log("•", ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const read = async (f, d) => { try { return JSON.parse(await fs.readFile(f, "utf8")); } catch { return d; } };
const median = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };
const day = () => new Date().toISOString().slice(0, 10);

async function get(url, headers = {}, tries = 5) {
  for (let a = 1; a <= tries; a++) {
    const r = await fetch(url, { headers: { "User-Agent": `Deskovky/4.0 (+${SITE})`, ...headers } }).catch(() => null);
    if (r?.status === 200) return r.text();
    if (r && [400, 401, 403, 404].includes(r.status)) throw new Error(`HTTP ${r.status}`);
    await sleep(PAUSE * 2 * a);
  }
  throw new Error("server neodpovídá");
}
async function rates() {
  const out = { CZK: 1, EUR: 24.5, USD: 21, GBP: 28.5, PLN: 5.7 };
  try {
    for (const l of (await get(CNB, {}, 2)).split("\n")) {
      const [, , n, code, v] = l.split("|"), x = parseFloat(String(v).replace(",", ".")) / +n;
      if (/^[A-Z]{3}$/.test(code || "") && x > 0) out[code] = x;
    }
  } catch (e) { log(`Kurzy ČNB nedostupné (${e.message}), použijí se přibližné.`); }
  return out;
}

// nejlevnější skladová nabídka v češtině nebo angličtině
export function shopOffer(items, rate) {
  const off = [];
  for (const it of items) {
    const v = it.versions && !Array.isArray(it.versions) ? it.versions.lang : null;
    const lang = arr(v).flatMap((x) => String(x).split(/[,\s/]+/)).filter(Boolean).map((x) => x.toUpperCase());
    if (lang.length && !lang.some((l) => ["CZ", "CS", "GB", "EN", "US"].includes(l))) continue;
    for (const p of arr(it.prices)) {
      const cost = +p.product * rate;
      if (p.stock === "Y" && cost > 40) off.push({ cost: Math.round(cost), ship: p.shipping_known === false || p.shipping_known === "false" ? null : Math.round(+p.shipping * rate), ctry: String(p.country || "").slice(0, 2), link: p.link || it.url, lang: lang.includes("CZ") || lang.includes("CS") ? "CZ" : lang.length ? "EN" : "" });
    }
  }
  off.sort((a, b) => a.cost - b.cost);
  return { best: off[0] || null, all: off.map((o) => o.cost) };
}
const COND = { new: "nová", likenew: "jako nová", verygood: "velmi dobrý stav", good: "dobrý stav" };
export function usedOffer(listings, R) {
  return arr(listings).map((l) => ({ cur: l.price?.currency, v: parseFloat(l.price?.value), cond: l.condition?.value, link: l.link?.href, date: l.listdate?.value }))
    .filter((l) => ["EUR", "CZK", "PLN"].includes(l.cur) && COND[l.cond] && l.v > 0 && /^https:\/\/([a-z]+\.)?boardgamegeek\.com\//.test(l.link || "") && !(Date.now() - new Date(l.date) > 200 * 864e5))
    .map((l) => ({ cost: Math.round(l.v * R[l.cur]), cond: COND[l.cond], link: l.link })).filter((l) => l.cost > 40).sort((a, b) => a.cost - b.cost)[0] || null;
}
// obvyklá cena: medián z vlastní historie, na začátku medián dnešních nabídek
export function usual(hist, today) {
  if (hist.length >= 14) return { typ: median(hist.map((h) => h[1])), basis: `běžná cena za ${hist.length} dní` };
  if (today.length >= 4) return { typ: median(today), basis: `srovnání ${today.length} obchodů` };
  return null;
}

export async function buildDeals() {
  const games = (await read("data/games.json", { games: [] })).games, cand = await read("data/candidates.json", {}), taste = await read("data/taste.json", {});
  const wish = (await read("data/wishlist.json", { items: [] })).items || [], recs = (await read("data/recs.json", { items: [] })).items || [];
  const prev = await read("data/deals.json", { items: [] }), hist = await read("data/prices.json", {});
  const owned = new Set(games.map((g) => g.id)), wid = new Set(wish.map((w) => +w.id)), names = games.map((g) => g.n.toLowerCase().replace(/[:(].*$/, "").trim()).filter((n) => n.length >= 4);
  const pool = new Map();
  for (const [id, g] of Object.entries(cand)) {
    if (owned.has(+id) || g.type !== "boardgame" || !g.n || (g.impl || []).some((x) => owned.has(x))) continue;
    const l = g.n.toLowerCase();
    if (names.some((o) => l === o || l.startsWith(o + ":") || l.startsWith(o + " ("))) continue;
    if (wid.has(+id) || (g.r >= C.minRating && g.v >= C.minVotes)) pool.set(+id, g);
  }
  for (const w of wish) if (!owned.has(+w.id) && !pool.has(+w.id)) pool.set(+w.id, { n: w.n, y: w.y, th: w.th || w.img || "", p: w.p || [0, 0], t: w.t || [0, 0], w: w.w || 0, r: w.r || 0, rk: w.rk || null });
  if (!pool.size) { log("Hlídač cen: zatím není z čeho vybírat."); return; }
  const R = await rates(), ids = [...pool.keys()], found = [], T = day();
  let okShop = 0, okUsed = 0;
  const shop = new Map(), used = new Map();
  for (let i = 0; i < ids.length; i += 20) {
    const part = ids.slice(i, i + 20);
    try {
      const d = JSON.parse(await get(`${BGP}?eid=${part.join(",")}&currency=EUR&destination=DE&delivery=PACKAGE,POSTOFFICE&sort=CHEAP2&sitename=${encodeURIComponent(SITE)}`));
      const rate = R[d.currency] || R.EUR;
      for (const id of part) { const it = arr(d.items).filter((x) => +x.external_id === id); if (it.length) shop.set(id, shopOffer(it, rate)); }
      okShop++;
    } catch (e) { log(`BoardGamePrices: ${e.message}`); if (!okShop) break; }
    await sleep(PAUSE);
  }
  if (TOKEN || process.env.BGG_API) for (let i = 0; i < ids.length; i += 20) {
    try {
      const doc = parseXML(await get(`${BGG}/thing?id=${ids.slice(i, i + 20).join(",")}&marketplace=1`, TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}), ["item", "link", "name", "listing"]);
      // <link> je i uvnitř nabídky, proto se bere první
      for (const it of arr(doc.items?.item)) used.set(+it.id, usedOffer(arr(it.marketplacelistings?.listing).map((l) => ({ ...l, link: arr(l.link)[0] })), R));
      okUsed++;
    } catch (e) { log(`GeekMarket: ${e.message}`); if (!okUsed) break; }
    await sleep(PAUSE);
  }
  if (!okShop && !okUsed) { log("Hlídač cen: zdroje neodpovídají, zůstávají poslední nabídky."); return; }

  for (const [id, g] of pool) {
    const s = shop.get(id), h = (hist[id] || []).filter((x) => x[0] !== T);
    const u = usual(h, s?.all || []);
    if (s?.best) hist[id] = [...h, [T, s.best.cost]].slice(-120);
    if (!u) continue;
    const base = { id, n: g.n, y: g.y, th: /^https:\/\/cf\.geekdo-images\.com\//.test(g.th || "") ? g.th : "", p: g.p, t: g.t, w: Math.round(g.w * 100) / 100, r: Math.round(g.r * 100) / 100, rk: g.rk || null, typ: Math.round(u.typ), basis: u.basis, wish: wid.has(id), why: (recs.find((x) => x.id === id)?.why || [])[0] || "" };
    const low = h.length >= 14 && s?.best && s.best.cost < Math.min(...h.map((x) => x[1]));
    const push = (o, drop, extra) => { const save = u.typ - o.cost, disc = save / u.typ; if (disc >= drop && save >= C.minSave && disc < 0.85) found.push({ ...base, price: o.cost, disc: Math.round(disc * 100), link: o.link, ...extra, score: disc * 1.2 + (g.r - 7) / 4 + (taste[id] || 0.4) * 0.6 + (wid.has(id) ? 0.6 : 0) + (low ? 0.15 : 0) }); };
    if (s?.best && /^https:\/\//.test(s.best.link || "")) push(s.best, wid.has(id) ? C.newDrop * 0.6 : C.newDrop, { used: false, ship: s.best.ship, ctry: s.best.ctry, lang: s.best.lang, low });
    const m = used.get(id);
    if (m) push(m, C.usedDrop, { used: true, cond: m.cond });
  }
  // stejná nabídka si nechá původní značku (aplikace na ni neupozorní dvakrát), výrazně levnější dostane novou
  const old = new Map(prev.items.map((d) => [`${d.id}${d.used}`, d]));
  found.sort((a, b) => b.score - a.score);
  const items = found.slice(0, C.keep).map((d) => { const o = old.get(`${d.id}${d.used}`), same = o && d.price > o.price0 * 0.9; return { ...d, score: Math.round(d.score * 100) / 100, since: same ? o.since : T, price0: same ? o.price0 : d.price, k: same ? o.k : `${d.id}-${d.used ? "u" : "n"}-${T}` }; });
  await fs.writeFile("data/prices.json", JSON.stringify(hist));
  await fs.writeFile("data/deals.json", JSON.stringify({ updated: new Date().toISOString(), watched: pool.size, items }));
  log(`Hlídač cen: sleduje ${pool.size} her, výhodných nabídek ${items.length}${items[0] ? `, nejlepší ${items[0].n} za ${items[0].price} Kč (−${items[0].disc} %)` : ""}.`);
}
if (import.meta.url === `file://${process.argv[1]}`) await buildDeals();
