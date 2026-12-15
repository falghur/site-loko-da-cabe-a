const cacheName = 'shen-zhen-site-v1';
const offline = '/escola-offline.html';
const assets = [offline, '/favicon.png', '/escola.webmanifest', '/portal/icon-192.png', '/portal/icon-512.png'];
const pages = /^\/(?:modalidades(?:\/[a-z0-9-]+)?|sobre|professores|horarios|contato|eventos|galeria|videos|loja(?:\/[a-z0-9-]+)?)?\/?$/;
self.addEventListener('install', event => event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets))));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (!url.search && assets.includes(url.pathname)) {
    event.respondWith(fetch(request).catch(() => caches.match(request, {cacheName})));
  } else if (request.mode === 'navigate' && pages.test(url.pathname)) {
    event.respondWith(fetch(request, {cache:'no-store'}).catch(() => caches.match(offline, {cacheName})));
  }
});
