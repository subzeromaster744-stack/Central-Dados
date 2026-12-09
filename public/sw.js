// Service worker: deixa o app abrir rápido e funcionar sem internet (as telas).
// Os dados (/api) sempre vêm do servidor. Arquivos do app: rede primeiro (sempre a versão nova),
// mas se a rede demorar mais de 2,5 s (sinal fraco) ou cair, usa a cópia guardada no celular.
const CACHE = 'qualidade-oleo-v7';
const ARQUIVOS = ['/', '/app.js', '/config.js', '/style.css', '/manifest.webmanifest', '/fontes/archivo-latin.woff2',
  '/icones/icone-192.png', '/icones/icone-512.png', '/icones/apple-touch-icon.png', '/icones/favicon-32.png'];
const ESPERA_MS = 2500;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // dados: só rede
  const chave = req.mode === 'navigate' ? '/' : req;
  if (url.pathname.startsWith('/fontes/')) { // fonte não muda: cópia guardada primeiro
    e.respondWith(caches.match(chave).then((hit) => hit || fetch(req)));
    return;
  }
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const rede = fetch(req).then((r) => { if (r.ok) c.put(chave, r.clone()); return r; });
    const guardado = await c.match(chave);
    if (!guardado) return rede.catch(() => new Response('Sem conexão', { status: 503 }));
    // corrida: a rede ganha se responder rápido; senão vai a cópia (a rede ainda atualiza a cópia por trás)
    return Promise.race([rede, new Promise((ok) => setTimeout(() => ok(guardado), ESPERA_MS))]).catch(() => guardado);
  })());
});
