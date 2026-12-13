const CACHE = 'grandmaster-v1';
const ASSETS = [
  './', './index.html', './css/app.css',
  './js/icons.js', './js/chess.js', './js/ai.js', './js/engine.js', './js/glicko.js',
  './js/store.js', './js/content.js', './js/coach.js', './js/board.js', './js/app.js',
  './engine/stockfish.js', './engine/stockfish.wasm',
  './manifest.webmanifest',
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(ASSETS.map(a => c.add(a)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
      return res;
    }).catch(() => hit))
  );
});
