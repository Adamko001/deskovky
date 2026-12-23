// Deskovky – offline režim a rychlé načítání
const V = "dk-v16";
const IMG = "dk-img-v2";
const SHELL = ["./", "index.html", "manifest.webmanifest", "icons/icon-192.png", "data/look.json", "data/sizes.json", "data/popisy.json", "data/pravidla.json",
  ...["anybody", "onest"].flatMap((f) => [`data/fonts/${f}-latin.woff2`, `data/fonts/${f}-latin-ext.woff2`])];

self.addEventListener("install", (e) => {
  // jeden chybějící soubor nesmí zastavit instalaci
  e.waitUntil(caches.open(V).then((c) => Promise.allSettled(SHELL.map((u) => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== V && k !== IMG).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  // Obálky, mapa náhledů a písma: hned z mezipaměti
  if (/\/covers\/|atlas\.webp|hrbety-|\/fonts\//.test(url.pathname)) {
    e.respondWith(caches.open(IMG).then(async (c) => (await c.match(req)) || fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; })));
    return;
  }
  // Stránka a data: nejdřív čerstvá verze, bez signálu uložená
  e.respondWith(fetch(req).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(V).then((c) => c.put(req, copy)); } return r; })
    .catch(() => caches.match(req, { ignoreSearch: req.mode === "navigate" }).then((r) => r || (req.mode === "navigate" ? caches.match("index.html") : Response.error()))));
});
