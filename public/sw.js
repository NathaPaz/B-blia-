// Service worker: funciona offline. Mude VERSION a cada nova publicação.
const VERSION = 'v21';
const SHELL = `shell-${VERSION}`;
const DATA = 'biblia-dados-v1'; // texto bíblico (não muda entre versões do app)
// livros com o texto corrigido: a cópia guardada no aparelho é trocada pela nova
const CORRIGIDOS = ['data/bible/LUK.json', 'data/bible/MRK.json', 'data/bible/ROM.json'];
const FILES = ['./', 'index.html', 'css/style.css', 'js/app.js', 'js/plans.js', 'js/core.js', 'js/reader.js', 'js/arrasto.js', 'js/views-home.js', 'js/views-plans.js', 'js/inicio/ceu.js', 'js/biblia/busca.js', 'js/biblia/estante.js', 'js/biblia/livros.js', 'js/views-bible.js', 'js/views-community.js', 'js/grupo/mural.js', 'js/grupo/notas.js', 'js/grupo/perguntas.js', 'js/leitura/leitura.js', 'js/leitura/texto.js', 'js/leitura/ouvir.js', 'js/views-you.js', 'js/path.js', 'js/install.js', 'js/notes.js', 'js/push.js', 'js/estudos/estudo.js', 'js/estudos/sinais.js', 'js/estudos/ano.js', 'js/estudos/cenas.js', 'js/mapa/mapa.js', 'js/mapa/indice.js', 'js/mapa/tela.js', 'js/mapa/dados.js', 'js/mapa/geo.js', 'js/mapa/previa.js', 'css/mapa.css', 'data/mapa/base.json', 'data/mapa/lugares.json', 'data/mapa/jornadas.json', 'icons/badge-96.png', 'fonts/literata-latin-opsz-normal.woff2', 'fonts/literata-latin-opsz-italic.woff2', 'fonts/ibm-plex-sans-latin-400-normal.woff2', 'fonts/ibm-plex-sans-latin-500-normal.woff2', 'fonts/ibm-plex-sans-latin-600-normal.woff2', 'data/books.json',
  'manifest.webmanifest', 'privacidade.html', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k !== SHELL && k !== DATA).map(k => caches.delete(k))
  )).then(() => caches.open(DATA)).then(c => Promise.all(CORRIGIDOS.map(f => c.delete(new URL(f, self.registration.scope).href))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // dados da conta: sempre da rede
  if (url.pathname.includes('/data/bible/') || url.pathname.includes('/data/ref/')) {
    // texto bíblico: cache primeiro
    e.respondWith(caches.open(DATA).then(async c => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request, { cache: 'no-cache' }); // sempre a versão atual do servidor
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

/* ---------- notificações no celular ---------- */
self.addEventListener('push', e => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { m = { body: e.data && e.data.text() }; }
  const title = m.title || 'Bíblia';
  e.waitUntil(Promise.all([
    self.registration.showNotification(title, {
      body: m.body || '', tag: m.tag, renotify: !!m.tag, data: { url: m.url || './' },
      icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', lang: 'pt-BR',
    }),
    typeof m.badge === 'number' && self.navigator.setAppBadge ? (m.badge > 0 ? self.navigator.setAppBadge(m.badge) : self.navigator.clearAppBadge()).catch(() => {}) : null,
  ]));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const target = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope)) {
        await w.focus();
        try { await w.navigate(target); } catch { w.postMessage({ go: new URL(target).hash }); }
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});
// o navegador trocou a inscrição: avisa o servidor com a nova
self.addEventListener('pushsubscriptionchange', e => {
  e.waitUntil((async () => {
    const { publicKey } = await fetch('api/push/key').then(r => r.json());
    const key = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((publicKey.length + 3) % 4)), c => c.charCodeAt(0));
    const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    await fetch('api/push/subscribe', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json', 'x-app': 'biblia' }, body: JSON.stringify({ subscription: sub.toJSON() }) });
  })().catch(() => {}));
});
