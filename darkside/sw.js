/* The Dark Side: offline support.
   Network first for everything on this site, so visitors always get the latest version when online;
   the saved copy is only used when the network is unavailable. Other sites' requests are never touched. */
const CACHE = 'darkside-v3';
const CORE = ['./', 'index.html', 'style.css', 'fonts/fonts.css', 'data.js', 'config.json', 'boot.js', 'app.js', 'live.js', 'investigate.js', 'viral.js', 'toolkit.js', 'tools2.js', 'tools3.js', 'shell.js', 'board.js', 'home.js', 'palette.js', 'mytools.js', 'points.js', 'customise.js', 'account.js', 'privacy.html', 'icon-192.png', 'manifest.webmanifest', 'fonts/plex-sans-400.woff2', 'fonts/plex-sans-500.woff2', 'fonts/plex-sans-600.woff2', 'fonts/plex-sans-700.woff2', 'fonts/plex-mono-400.woff2', 'fonts/plex-mono-500.woff2', 'fonts/plex-mono-600.woff2', 'fonts/plex-cond-600.woff2', 'fonts/plex-cond-700.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()).catch(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('darkside-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(req).then((res) => {
      if (res && res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
