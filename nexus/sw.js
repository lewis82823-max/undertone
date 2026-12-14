/* Nexus Chess service worker — offline cache */
const CACHE = 'nexus-v1';
const ASSETS = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest',
  'js/icons.js', 'js/chess.js', 'js/ai.js', 'js/engine.js', 'js/glicko.js', 'js/store.js',
  'js/puzzlepack.js', 'js/data-openings.js', 'js/data-masters.js', 'js/data-content.js',
  'js/data-courses.js', 'js/pgn.js', 'js/coach.js', 'js/board.js',
  'js/app-core.js', 'js/view-dashboard.js', 'js/view-play.js', 'js/view-openings.js',
  'js/view-masters.js', 'js/view-coach.js', 'js/view-tactics.js', 'js/view-academy.js',
  'js/view-profile.js', 'js/view-owner.js',
  'engine/stockfish.js', 'engine/stockfish.wasm',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => {
    if (res.ok && e.request.url.startsWith(self.location.origin)) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); }
    return res;
  }).catch(() => caches.match('index.html'))));
});
