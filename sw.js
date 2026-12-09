// Service worker: de app werkt offline. Kaarttegels en adreszoeken gaan altijd via het netwerk.
const VERSION = 'tuinontwerp-v136';
const SHELL = [
  './',
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'js/app.js',
  'js/assets.js',
  'js/shadows.js',
  'js/sun.js',
  'js/sunpanel.js',
  'js/brushes.js',
  'js/buildings.js',
  'js/camera.js',
  'js/edit.js',
  'js/export.js',
  'js/geom.js',
  'js/guides.js',
  'js/icons.js',
  'js/items.js',
  'js/map.js',
  'js/model.js',
  'js/parallel.js',
  'js/patterns.js',
  'js/pdf.js',
  'js/plantpanel.js',
  'js/planting.js',
  'js/plantdraw.js',
  'js/plantdb.js',
  'js/combos.js',
  'js/borders.js',
  'js/borderdata.js',
  'js/elplants.js',
  'js/groenten.js',
  'js/siergroente.js',
  'js/oogst.js',
  'js/nlnamen.js',
  'js/agm.js',
  'js/moestuin.js',
  'js/colour.js',
  'js/electra.js',
  'data/nlnamen.json',
  'js/composer.js',
  'js/planttool.js',
  'js/arc.js',
  'js/scene3d.js',
  'js/scatter.js',
  'js/plantlist.js',
  'js/wish.js',
  'js/gardenpanel.js',
  'js/esveld.js',
  'js/traits.js',
  'js/checks.js',
  'js/site.js',
  'js/elevation.js',
  'js/flora3d.js',
  'js/models3d.js',
  'js/walk.js',
  'js/vendor/tuin3d.js',
  'js/region.js',
  'js/walls.js',
  'js/snap.js',
  'js/pdok.js',
  'js/render.js',
  'js/select.js',
  'js/stencils.js',
  'js/storage.js',
  'js/tools.js',
  'js/units.js',
  'js/version.js', 'js/smartguides.js', 'js/union.js', 'js/fences.js', 'js/bonds.js', 'js/pavepanel.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Eigen bestanden: eerst netwerk (zodat updates direct binnenkomen), anders de cache.
// 'no-cache': altijd bij de server navragen of er een nieuwere versie is, ook als de browser het bestand
// nog bewaard heeft (GitHub Pages laat browsers bestanden tot 10 minuten bewaren).
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(event.request, copy));
        return res;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true })),
  );
});
