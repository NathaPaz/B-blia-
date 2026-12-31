// Service worker: funciona offline. Mude VERSION a cada nova publicação.
const VERSION = 'v23';
const SHELL = `shell-${VERSION}`;
const DATA = 'biblia-dados-v2'; // texto bíblico. Corrigiu algum livro? Aumente o número: os aparelhos baixam de novo
const FILES = ['./', 'index.html', 'css/style.css', 'js/app.js', 'js/plans.js', 'js/core.js', 'js/reader.js', 'js/arrasto.js', 'js/views-home.js', 'js/views-plans.js', 'js/inicio/ceu.js', 'js/conta.js', 'js/memoria.js', 'js/ano.js', 'js/grupo/encontro.js', 'js/biblia/busca.js', 'js/biblia/estante.js', 'js/biblia/livros.js', 'js/biblia/titulos.js', 'data/titulos.json', 'data/peso.txt', 'js/views-bible.js', 'js/views-community.js', 'js/grupo/mural.js', 'js/grupo/notas.js', 'js/grupo/perguntas.js', 'js/leitura/leitura.js', 'js/leitura/texto.js', 'js/leitura/ouvir.js', 'js/views-you.js', 'js/path.js', 'js/install.js', 'js/notes.js', 'js/push.js', 'js/estudos/estudo.js', 'js/estudos/sinais.js', 'js/estudos/ano.js', 'js/estudos/cenas.js', 'js/mapa/mapa.js', 'js/mapa/indice.js', 'js/mapa/tela.js', 'js/mapa/dados.js', 'js/mapa/geo.js', 'js/mapa/previa.js', 'css/mapa.css', 'data/mapa/base.json', 'data/mapa/lugares.json', 'data/mapa/jornadas.json', 'icons/badge-96.png', 'fonts/literata-latin-opsz-normal.woff2', 'fonts/literata-latin-opsz-italic.woff2', 'fonts/ibm-plex-sans-latin-400-normal.woff2', 'fonts/ibm-plex-sans-latin-500-normal.woff2', 'fonts/ibm-plex-sans-latin-600-normal.woff2', 'data/books.json',
  'manifest.webmanifest', 'privacidade.html', 'icons/icon-192.png', 'icons/icon-512.png'];

let lentaAte = 0;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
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
  // app: rede primeiro (pega atualizações). Se a internet estiver lenta ou ausente, abre na hora com a cópia guardada
  // e deixa a cópia nova pronta para a próxima vez.
  const chave = e.request.mode === 'navigate' && !url.pathname.endsWith('privacidade.html') ? 'index.html' : e.request;
  const rede = fetch(e.request).then(async res => {
    if (res.ok) await (await caches.open(SHELL)).put(chave, res.clone());
    return res;
  });
  e.waitUntil(rede.catch(() => {}));
  e.respondWith((async () => {
    const espera = Date.now() < lentaAte ? 0 : 700;
    const r = await Promise.race([rede.catch(() => null), new Promise(ok => setTimeout(ok, espera, null))]);
    if (r) return r;
    const copia = await caches.match(chave, { ignoreSearch: true });
    if (!copia) return rede;
    lentaAte = Date.now() + 20000; // o resto desta abertura também vem da cópia
    return copia;
  })());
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
