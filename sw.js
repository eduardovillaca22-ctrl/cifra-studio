/* Service worker: abre rápido e funciona sem internet (rede primeiro, cópia local se offline) */
const CACHE = 'cifra-studio-v11';
const SHELL = ['./', 'index.html', 'css/app.css', 'config.js', 'js/icons.js', 'js/chords.js', 'js/diagrams.js', 'js/audio.js', 'js/store.js', 'js/cloud.js', 'js/editor.js', 'js/export.js', 'js/print.js', 'js/app.js', 'icon.svg', 'manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request).then((m) => m || caches.match('index.html'))));
});
