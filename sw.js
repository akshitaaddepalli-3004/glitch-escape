/* Glitch Escape: offline support for the installed game.
 * When you change any game file, run `python3 scripts/bump_version.py` before pushing.
 * It bumps VERSION here and the ?v= numbers in index.html, so players get the new files
 * instead of their saved copies. */
const VERSION = 'glitch-escape-v15';
const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css?v=15',
  './js/config.js?v=15',
  './js/character.js?v=15',
  './js/meta.js?v=15',
  './js/audio.js?v=15',
  './js/game.js?v=15',
  './js/ui.js?v=15',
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
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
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
