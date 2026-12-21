// Service worker : garde une copie des fichiers du site pour qu'il s'ouvre sans réseau.
// Tous les fichiers viennent de la même version : une page ancienne avec un script récent bloquerait l'application.
// Une nouvelle version s'installe en entier à côté, puis la page affiche « Nouvelle version disponible ».
// Le taux du jour ne passe jamais par ici : il est gardé par l'application (js/taux.js).

const CACHE = 'tauxnet-0.3.0'; // suit la version : « npm run version-suivante 0.2.0 »
const EN_LOCAL = self.location.hostname === 'localhost'; // en développement, toujours les fichiers du disque
const FICHIERS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'favicon.svg',
  'logo.svg',
  'css/tokens.css',
  'css/app.css',
  'js/app.js',
  'js/demarrage.js',
  'js/ecran-historique.js',
  'js/historique.js',
  'js/page.js',
  'js/core.js',
  'js/partage.js',
  'js/storage.js',
  'js/taux.js',
  'fonts/outfit-latin.woff2',
  'icons/apple-touch-icon.png',
  'icons/icone-192.png',
  'icons/icone-512.png',
];
const ADRESSES = new Set(FICHIERS.map((f) => new URL(f, self.registration.scope).href));

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FICHIERS.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const nom of await caches.keys()) if (nom !== CACHE) await caches.delete(nom);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  url.search = '';
  url.hash = ''; // page ouverte directement sur #historique
  if (e.request.method !== 'GET' || !ADRESSES.has(url.href)) return;
  e.respondWith((async () => {
    const copie = await (await caches.open(CACHE)).match(url.href);
    if (EN_LOCAL) return fetch(url.href, { cache: 'no-store' }).catch(() => copie || Response.error());
    return copie || fetch(url.href, { cache: 'no-cache' });
  })());
});
