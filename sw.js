/* Misemio — works without a connection.
   Network first, so a new release shows on the next open; the saved copy answers when the network is missing or slow.
   Recipes are not here: they live in the app's own storage. */
const CACHE = 'misemio-v3';
const SHELL = ['./', 'index.html', 'assets/tokens.css', 'assets/components.css', 'assets/ui.js', 'assets/data.js', 'assets/scan.js', 'assets/shots.js', 'assets/app.js',
  'assets/img/splash-light.webp', 'assets/img/splash-dark.webp', 'assets/img/icon-192.png', 'manifest.webmanifest'];
const FONTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((keys) => Promise.all(keys.filter((k) => k.startsWith('misemio-') && k !== CACHE).map((k) => caches.delete(k))))
  .then(() => self.clients.claim())));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || (url.origin !== location.origin && !FONTS.includes(url.hostname))) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request, { ignoreSearch: url.origin === location.origin });
    /* Fonts and the text reader never change under the same address */
    if (saved && (FONTS.includes(url.hostname) || url.pathname.includes('/vendor/'))) return saved;
    const fresh = fetch(e.request).then((r) => { if (r.ok || r.type === 'opaque') cache.put(e.request, r.clone()); return r; });
    if (!saved) return fresh;
    fresh.catch(() => {});
    return Promise.race([fresh.catch(() => saved), new Promise((ok) => setTimeout(() => ok(saved), 4000))]);
  })());
});
