/* Glitch Escape: offline support for the installed game.
 * When you change any game file, bump VERSION here and the ?v= numbers in index.html,
 * so players get the new files instead of the cached ones. */
const VERSION = 'glitch-escape-v8';
const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css?v=8',
  './js/config.js?v=8',
  './js/character.js?v=8',
  './js/meta.js?v=8',
  './js/audio.js?v=8',
  './js/game.js?v=8',
  './js/ui.js?v=8',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('glitch-escape-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  // The page itself: try the network first so updates show up, and fall back to the saved copy offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put('./index.html', copy)); return res; })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Scripts, styles and icons: use the saved copy, and save anything new the first time it loads.
  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }))
  );
});
