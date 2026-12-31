// Fonctionne hors connexion : réseau d'abord, copie locale en secours. Les poésies et les progrès ne passent jamais ici
// (ils restent dans la mémoire de la page) ; la lecture des PDF (dossier de Répétition) est gardée à sa première utilisation.
const CACHE = 'poesies-0.3.0';
// Lecture des photos (8 Mo) : gardée à la première utilisation, reprise telle quelle d'une version à l'autre.
const READER = 'poesies-lecture-1';
const SHELL = ['./', 'index.html', 'photo.js', 'guide.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('poesies-') && k !== CACHE && k !== READER).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  // vérification du mode avion : toujours par le réseau, jamais depuis la copie locale
  if (url.pathname.endsWith('/ping.txt')) return;
  if (url.pathname.includes('/poesies/lecture/')) {
    e.respondWith(caches.open(READER).then((c) => c.match(url.pathname).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) c.put(url.pathname, res.clone());
      return res;
    }))));
    return;
  }
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match('index.html'))),
  );
});
