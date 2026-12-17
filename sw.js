importScripts('config.js');
const VERSION = 'cablescan-' + self.CABLE_CONFIG.version;   // sale de config.js: una sola cifra que cambiar
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'stats.js', 'routes.js', 'cc.js', 'bg.jpg', 'bg-m.jpg', 'viewer.js', 'library.js', 'cx.js', 'cxlist.js', 'colfilter.js', 'changes.js', 'cxchanges.js', 'sistemas.js', 'informe.js', 'buscar.js', 'alm.js', 'avisos.js', 'nx.js', 'nx.css', 'vendor/pdf.min.js', 'vendor/pdf.worker.min.js', 'config.js', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png',
  'icon-maskable-512.png', 'apple-touch-icon.png',
  'fonts/b612-latin-400-normal.woff2', 'fonts/b612-latin-700-normal.woff2',
  'fonts/b612-mono-latin-400-normal.woff2', 'fonts/b612-mono-latin-700-normal.woff2',
  'vendor/xlsx.full.min.js', 'vendor/zxing.min.js', 'vendor/jspdf.umd.min.js', 'vendor/jspdf.plugin.autotable.min.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const isData = new URL(req.url).pathname.endsWith('/data.json');
  if (isData) {
    // datos: red primero, caché si no hay conexión
    e.respondWith(fetch(req).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put('data.json', c)); return r; })
      .catch(() => caches.match('data.json')));
    return;
  }
  // resto (la app): primero la red, para que siempre salga la versión más nueva; si no hay red o tarda más de 4 s, la copia guardada
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    try {
      const r = await Promise.race([fetch(req), new Promise((_, no) => setTimeout(() => no(new Error('lento')), 4000))]);
      if (r && r.ok) cache.put(req, r.clone());
      return r;
    } catch (err) {
      const hit = await cache.match(req) || await caches.match(req);
      if (hit) return hit;
      throw err;
    }
  })());
});

/* al tocar un aviso, abre la app directo en la pantalla del cambio */
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const go = (e.notification.data && e.notification.data.go) || 'cambios';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) { if ('focus' in c) { c.postMessage({ go }); return c.focus(); } }
    return self.clients.openWindow('./#' + go);
  }));
});
