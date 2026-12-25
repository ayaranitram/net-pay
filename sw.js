// Net Pay. Copyright (c) 2026 Martin Carlos Araya. All rights reserved. See LICENSE.txt.
// Lets the installed game open without a connection. Online, the newest files always win.
const CACHE = 'netpay-files-1';
const FILES = ['./', 'index.html', 'rules.js', 'field.js', 'game.js', 'manifest.webmanifest', 'favicon.svg', 'LICENSE.txt',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
  ...[400, 500, 600].map(w => `fonts/barlow-latin-${w}-normal.woff2`), ...[600, 700, 800].map(w => `fonts/barlow-condensed-latin-${w}-normal.woff2`)];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', e => {
  // other pages on the same github.io address have caches of their own: remove only ours
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('netpay-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || !r.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), saved = await c.match(r, { ignoreSearch: true });
    const fresh = fetch(r.url, { cache: 'no-cache' }).then(a => { if (a.ok) c.put(r.url.split(/[?#]/)[0], a.clone()); return a; });
    if (!saved) return fresh;
    // with a saved copy at hand, do not wait long for a poor connection
    return Promise.race([fresh.then(a => (a.ok ? a : saved), () => saved), new Promise(go => setTimeout(go, 3000, saved))]);
  })());
});
