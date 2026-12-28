// Service worker: funciona offline. Mude VERSION a cada nova publicação.
const VERSION = 'v10';
const SHELL = `shell-${VERSION}`;
const DATA = 'biblia-dados-v1'; // texto bíblico (não muda entre versões do app)
const FILES = ['./', 'index.html', 'css/style.css', 'js/app.js', 'js/plans.js', 'js/core.js', 'js/reader.js', 'js/views-home.js', 'js/views-plans.js', 'js/views-bible.js', 'js/views-community.js', 'js/views-you.js', 'js/path.js', 'js/install.js', 'js/notes.js', 'fonts/literata-latin-opsz-normal.woff2', 'fonts/literata-latin-opsz-italic.woff2', 'fonts/ibm-plex-sans-latin-400-normal.woff2', 'fonts/ibm-plex-sans-latin-500-normal.woff2', 'fonts/ibm-plex-sans-latin-600-normal.woff2', 'data/books.json',
  'manifest.webmanifest', 'privacidade.html', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k !== SHELL && k !== DATA).map(k => caches.delete(k))
  )).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // dados da conta: sempre da rede
  if (url.pathname.includes('/data/bible/')) {
    // texto bíblico: cache primeiro
    e.respondWith(caches.open(DATA).then(async c => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }));
    return;
  }
  // app: rede primeiro (pega atualizações), cache se estiver offline
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(SHELL).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
