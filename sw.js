/* Service Worker — تخزين مؤقت للعمل دون إنترنت (PWA)
   سياسة: الشبكة أولاً مع تحديث الكاش، والرجوع للكاش عند انقطاع الإنترنت.
   هذا يضمن وصول التحديثات فوراً عند توفّر الخادم، مع بقاء العمل أوفلاين. */
const CACHE = 'site-shell-v1';
const ASSETS = [
  './', './index.html', './app.js', './manifest.webmanifest', './icon.svg'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS).catch(() => {})).then(() => self.skipWaiting()));
});
self.addEventListener('message', e => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match(e.request))
  );
});
