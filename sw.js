// Install each app version as a unit. The rolling data lives in lift.data.
const CACHE = 'lift-b0c391926c';
const ASSETS = ['./', './index.html', './style.css', './logic.js', './app.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png',
  './images/bar.webp', './images/cable.webp', './images/db.webp', './images/fly.webp', './images/incline.webp', './images/lat.webp', './images/legcurl.webp', './images/legpress.webp', './images/medal.webp', './images/press.webp', './images/rope.webp', './images/row.webp'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(path => new Request(path, {cache: 'reload'})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('lift-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Never mix markup or scripts from different versions when the signal drops.
const files = new Set(ASSETS.map(path => new URL(path, self.registration.scope).pathname));
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || !files.has(url.pathname)) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(req, {ignoreSearch:true})).then(hit => hit || fetch(req)));
});
