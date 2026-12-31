// Guarda o app no aparelho para abrir sem internet.
// A versão é calculada a partir dos arquivos: rode "node versao.js" depois de mudar qualquer um deles.
const VERSION = '3b3bfb6c26';
const FILES = [
  'index.html', 'styles.css', 'logic.js', 'app.js', 'pwa.js', 'manifest.webmanifest',
  'fontes/outfit.woff2', 'icones/icone-180.png', 'icones/icone-192.png', 'icones/icone-512.png',
];
// A página é guardada como "./": algumas hospedagens redirecionam index.html, e uma resposta redirecionada não abre o app.
const PAGE = './';
const PREFIX = 'volei-';
const CACHE = PREFIX + VERSION;

self.addEventListener('install', (e) => {
  // "reload" ignora cópias antigas do navegador. Se um arquivo falhar, a versão atual continua valendo.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f === 'index.html' ? PAGE : f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE);
    await Promise.all(old.map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// A versão nova só assume quando a pessoa toca em "Atualizar".
self.addEventListener('message', (e) => { if (e.data === 'atualizar') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request.mode === 'navigate' ? PAGE : e.request, { ignoreSearch: true });
    return saved || fetch(e.request);
  })());
});
