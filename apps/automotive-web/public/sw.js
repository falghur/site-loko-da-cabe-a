const prefix = "guara-motors-offline-";
const cacheName = prefix + "v2";
const offline = "/offline.html";
const assets = [offline, "/icons/guara-192.png", "/icons/guara-512.png", "/manifest.webmanifest"];
const publicPage = /^\/(?:veiculos(?:\/[a-z0-9-]+)?|radar|contato|agendar-visita|o-que-vem-por-ai|videos|sobre|privacidade)?\/?$/;

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (!url.search && assets.includes(url.pathname)) {
    event.respondWith(fetch(request).catch(() => caches.match(request, { cacheName })));
    return;
  }
  // Never store SSR responses, API data, media or submissions. The router falls
  // back to a document navigation when its own HTML fetch cannot reach the server.
  if (request.mode === "navigate" && publicPage.test(url.pathname)) {
    event.respondWith(fetch(request, { cache: "no-store" }).catch(() => caches.match(offline, { cacheName })));
  }
});
