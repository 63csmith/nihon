// Keeps the app opening without a connection. Bump VERSION when any file here changes.
const VERSION = 'trip-v28';
const FONTS = 'trip-fonts';
const SHELL = ['./', './index.html', './config.js', './map-zoom.js', './pattern.js', './geo.json', './manifest.webmanifest', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'];

let hadOld = false;
self.addEventListener('install', (e) => e.waitUntil(caches.keys().then((ks) => { hadOld = ks.some((k) => k.startsWith('trip-v') && k !== VERSION); }).then(() => caches.open(VERSION)).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
// Other apps can share this web address, so only this app's own old copies are removed.
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('trip-') && k !== VERSION && k !== FONTS).map((k) => caches.delete(k)))).then(async () => {
  await self.clients.claim();
  // A page left open from an earlier version reloads itself once, so nobody keeps using old code.
  if (hadOld) for (const c of await self.clients.matchAll({ type: 'window' })) if (c.navigate) c.navigate(c.url).catch(() => {});
})));

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  if (url.origin === self.location.origin) {
    // Newest version first, saved copy when offline or slow.
    e.respondWith((async () => {
      const c = await caches.open(VERSION), key = req.mode === 'navigate' ? './index.html' : req;
      const net = fetch(req.mode === 'navigate' ? req.url : req, { cache: 'no-cache' }).then((r) => { if (r.ok) c.put(key, r.clone()); return r; });
      const saved = await c.match(key, { ignoreSearch: true });
      if (!saved) return net;
      return Promise.race([net.catch(() => saved), new Promise((ok) => setTimeout(() => ok(saved), 2500))]);
    })());
  } else if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.open(FONTS).then((c) => c.match(req).then((hit) => hit || fetch(req).then((r) => { c.put(req, r.clone()); return r; }))));
  }
});
