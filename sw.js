/* Roadbook · service worker: l'app si apre anche senza rete (rete prima, copia salvata come riserva o se la rete tarda) */
var CACHE = 'roadbook-v81';
var FILES = ['./', 'index.html', 'style.css', 'logic.js', 'ui.js', 'i18n.js', 'api.js', 'common.js', 'xls.js', 'places.js', 'views-run.js', 'views-people.js', 'views-admin.js', 'views-weather.js', 'wxscene.js', 'views-meteo.js', 'views-sos.js', 'sos.js', 'push.js', 'ic-crypto.js', 'extras.js', 'vendor/qrcode.js', 'vendor/jsqr.js', 'vendor/jspdf.umd.min.js', 'views-pay.js', 'review.js', 'live.js', 'lost.js', 'ride.js', 'intercom.js', 'help.js', 'search.js', 'home.js', 'views-report.js', 'views-profile.js', 'privacy.js', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'roma-chapter-logo.png', 'rc-watermark.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
/* con rete debole non si resta sulla pagina bianca: dopo 3 secondi si usa la copia salvata (la rete aggiorna comunque la copia) */
var WAIT_MS = 3000;
self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  var net = fetch(req).then(function (res) {
    if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { return c.put(req, copy); }); }
    return res;
  });
  var saved = function () { return caches.match(req).then(function (r) { return r || (req.mode === 'navigate' ? caches.match('index.html') : null); }); };
  e.respondWith(new Promise(function (resolve) {
    var done = false, finish = function (r) { if (!done && r) { done = true; resolve(r); } };
    var timer = setTimeout(function () { saved().then(finish); }, WAIT_MS);
    net.then(function (r) { clearTimeout(timer); finish(r); }, function () {
      clearTimeout(timer); saved().then(function (r) { finish(r || Response.error()); });
    });
  }));
  e.waitUntil(net.then(function () {}, function () {}));
});

/* notifiche push per le emergenze (arrivano anche ad app chiusa) */
self.addEventListener('push', function (e) {
  var d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) {}
  e.waitUntil(self.registration.showNotification(d.title || '9076 RoadBook', {
    body: d.body || '', tag: d.tag || 'sos', renotify: true, requireInteraction: true, icon: 'icon-180.png', badge: 'icon-180.png',
    vibrate: [300, 150, 300, 150, 300], data: { url: d.url || './' }
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
    var url = (e.notification.data && e.notification.data.url) || './';
    for (var i = 0; i < cs.length; i++) { if ('focus' in cs[i]) { cs[i].postMessage({ type: 'open', url: url }); return cs[i].focus(); } }
    return self.clients.openWindow(url);
  }));
});
