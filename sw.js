// Service worker : garde une copie des fichiers du site pour qu'il s'ouvre sans réseau.
// Réseau d'abord (la version en ligne est toujours la plus récente), copie locale si le réseau manque.
// Le taux du jour ne passe jamais par ici : il est gardé par l'application (js/taux.js).

const CACHE = 'tauxnet-0.2.0'; // suit la version : « npm run version-suivante 0.2.0 »
const DELAI_RESEAU = 3000; // ms
const FICHIERS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'favicon.svg',
  'logo.svg',
  'css/tokens.css',
  'css/app.css',
  'js/app.js',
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
  if (e.request.method !== 'GET' || !ADRESSES.has(url.href)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const copie = await cache.match(url.href);
    // « no-cache » : sinon le navigateur peut resservir l'ancienne version pendant 10 minutes (réglage de GitHub Pages).
    const reseau = fetch(url.href, { cache: 'no-cache' }).then(async (reponse) => {
      if (reponse.ok) await cache.put(url.href, reponse.clone());
      else if (copie) return copie; // 404 ou 5xx pendant un déploiement : la copie locale vaut mieux
      return reponse;
    });
    if (!copie) return reseau;
    // Réseau trop lent ou absent : la copie locale sert au bout de 3 s.
    const delai = new Promise((suite) => setTimeout(() => suite(copie), DELAI_RESEAU));
    return Promise.race([reseau.catch(() => copie), delai]);
  })());
});
