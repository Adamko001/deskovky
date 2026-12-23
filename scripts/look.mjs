// Z obálek připraví podklady pro regál:
//   data/look.json  – barvy hřbetu, poměr stran obálky a pozice v náhledové mapě
//   data/hrbety-N.webp – boky krabic: pás obálky se skutečným logem hry, ve správném poměru stran
//   data/atlas.webp – jedna malá mapa náhledů všech her (rychlé načtení na mobilu)
// Spouští se sám na konci scripts/fetch-bgg.mjs. Ručně: node scripts/look.mjs
import fs from "node:fs/promises";

const log = (...a) => console.log("•", ...a);
const S = 72, COLS = 18; // velikost náhledu v px a počet sloupců v mapě

const lum = ([r, g, b]) => { const f = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const hex = (c) => "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const sat = ([r, g, b]) => { const M = Math.max(r, g, b), m = Math.min(r, g, b); return M ? (M - m) / M : 0; };

// Hlavní barva = nejčastější výrazná barva obálky (okraj má větší váhu, jako u skutečné krabice)
function palette(px, w, h) {
  const bins = new Map();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 3, c = [px[i], px[i + 1], px[i + 2]];
    const edge = x < 4 || x >= w - 4 || y < 3 || y >= h - 3 ? 1.8 : 1;
    const k = c.map((v) => v >> 5).join();
    const b = bins.get(k) || { n: 0, s: [0, 0, 0] };
    b.n += edge; c.forEach((v, j) => (b.s[j] += v * edge)); bins.set(k, b);
  }
  const cl = [...bins.values()].map((b) => ({ n: b.n, c: b.s.map((v) => v / b.n) }));
  const score = (b) => { const M = Math.max(...b.c); return b.n ** 0.7 * (0.25 + sat(b.c) * 1.5) * (M < 45 ? 0.35 : 1); };
  cl.sort((a, b) => score(b) - score(a));
  const main = cl[0].c;
  const second = (cl.slice(1).filter((b) => dist(b.c, main) > 95).sort((a, b) => score(b) - score(a))[0] || { c: lum(main) > 0.3 ? [30, 26, 34] : [244, 232, 208] }).c;
  const W = [255, 255, 255], K = [22, 18, 28];
  let ink = contrast(main, second) >= 4.5 ? second : contrast(main, W) >= contrast(main, K) * 0.8 ? W : K;
  let bg = main;
  // když text není čitelný, hřbet se o kousek ztmaví nebo zesvětlí
  for (let i = 0; i < 12 && contrast(bg, ink) < 4.5; i++) bg = bg.map((v) => (lum(ink) > 0.4 ? v * 0.9 : v + (255 - v) * 0.12));
  return { a: hex(bg), b: hex(second), i: hex(ink) };
}


const SL = 440, SC = 4, PER = 76; // délka hřbetu v px, sloupce a počet hřbetů v jednom souboru

// Bok krabice: pás obálky kolem loga (scripts/logos.json). Co na bok chybí, doplní okraj obálky.
async function spine(sharp, buf, w, h, box, size) {
  const [H, W, D] = size, L = Math.max(H, W), a = D / L, [x0, y0, x1, y1] = box;
  const lw = (x1 - x0) * w, lh = (y1 - y0) * h, cx = ((x0 + x1) / 2) * w, cy = ((y0 + y1) / 2) * h;
  let ch = Math.max(lh * 1.04, Math.min(D * (w / W), (lw / 0.66) * a), lw * 1.05 * a);
  ch = Math.min(h, ch);
  const cw = ch / a, top = Math.round(Math.max(0, Math.min(h - ch, cy - ch / 2)));
  const L0 = Math.round(cx - cw / 2), R0 = Math.round(cx + cw / 2), l = Math.max(0, L0), r = Math.min(w, R0);
  const el = l - L0, er = R0 - r, hh = Math.max(8, Math.round(ch));
  const strip = await sharp(buf).removeAlpha().extract({ left: l, top, width: r - l, height: Math.min(hh, h - top) }).png().toBuffer();
  const ow = r - l + el + er, layers = [];
  // okraje: zrcadlo volného místa vedle loga, rozmazané do ztracena
  const side = async (e, free, left) => {
    if (e < 1) return;
    const take = Math.max(3, Math.min(Math.round(free * 0.9), e, r - l)), hs = Math.min(hh, h - top);
    let p = sharp(strip).extract({ left: left ? 0 : r - l - take, top: 0, width: take, height: hs }).flop();
    const b = await p.png().toBuffer();
    const img = await sharp(b).resize(e + 2, hs, { fit: "fill" }).blur(Math.min(6, 1 + e / take)).png().toBuffer();
    layers.push({ input: img, left: left ? 0 : ow - e - 2, top: 0 });
  };
  await side(el, x0 * w - l, true); await side(er, r - x1 * w, false);
  layers.push({ input: strip, left: el, top: 0 });
  const full = await sharp({ create: { width: ow, height: Math.min(hh, h - top), channels: 3, background: "#222" } }).composite(layers).png().toBuffer();
  return sharp(full).resize(SL, Math.max(12, Math.round(SL * a)), { fit: "fill", kernel: "lanczos3" }).sharpen({ sigma: 0.6 }).png().toBuffer();
}

export async function buildLook() {
  let sharp;
  try { sharp = (await import("sharp")).default; } catch { log("sharp není k dispozici, vzhled regálu se nepřepočítal"); return; }
  const { games } = JSON.parse(await fs.readFile("data/games.json", "utf8"));
  const rd = async (f) => { try { return JSON.parse(await fs.readFile(f, "utf8")); } catch { return {}; } };
  const logos = await rd("scripts/logos.json"), sizes = await rd("data/sizes.json");
  const out = {}, tiles = [], sp = [];
  for (const g of games) {
    if (!g.cov) continue;
    try {
      const buf = await fs.readFile(g.cov);
      const { width, height } = await sharp(buf).metadata();
      const { data, info } = await sharp(buf).removeAlpha().toColourspace("srgb").resize(40, 40, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
      const n = tiles.length;
      tiles.push({ input: await sharp(buf).resize(S, S, { fit: "cover" }).png().toBuffer(), left: (n % COLS) * S, top: Math.floor(n / COLS) * S });
      out[g.id] = { ...palette(data, info.width, info.height), r: Math.round((width / height) * 100) / 100, n };
      const sz = sizes[g.id];
      if (logos[g.id] && sz) try { const b = await spine(sharp, buf, width, height, logos[g.id], sz); sp.push({ id: g.id, b, h: Math.max(12, Math.round((SL * sz[2]) / Math.max(sz[0], sz[1]))) }); } catch (e) { log(`Hřbet ${g.n}: ${e.message}`); }
    } catch (e) { log(`Obálku ${g.id} nejde zpracovat (${e.message})`); }
  }
  // hřbety seskládané do několika souborů
  const sheets = [];
  for (let k = 0; k * PER < sp.length; k++) {
    const part = sp.slice(k * PER, k * PER + PER).sort((a, b) => a.h - b.h), lay = [], y = Array(SC).fill(0);
    for (const s of part) { const c = y.indexOf(Math.min(...y)); lay.push({ input: s.b, left: c * SL, top: y[c] }); out[s.id].s = [k, c * SL, y[c], s.h]; y[c] += s.h; }
    const size = [SC * SL, Math.max(...y)];
    await sharp({ create: { width: size[0], height: size[1], channels: 3, background: "#222" } }).composite(lay).webp({ quality: 80 }).toFile(`data/hrbety-${k}.webp`);
    sheets.push(size);
  }
  let h = 7; for (const g of games) for (const c of g.id + g.img + (sizes[g.id] || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const ver = h.toString(36); // změní se jen se změnou sbírky
  const rows = Math.max(1, Math.ceil(tiles.length / COLS));
  await sharp({ create: { width: COLS * S, height: rows * S, channels: 3, background: "#222" } }).composite(tiles).webp({ quality: 74 }).toFile("data/atlas.webp");
  await fs.writeFile("data/look.json", JSON.stringify({ cols: COLS, rows, sl: SL, sheets, v: ver, g: out }));
  log(`Regál: připraveno ${tiles.length} krabic.`);
}

if (import.meta.url === `file://${process.argv[1]}`) await buildLook();
