const cacheName = "school-portal-public-v2";
const publicFiles = ["/portal/offline.html", "/portal/icon-192.png", "/portal/icon-512.png", "/portal/icon-512-maskable.png"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(publicFiles)));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith("school-portal-public-") && key !== cacheName)
    .map(key => caches.delete(key)))));
});

self.addEventListener("message", event => {
  if (event.data === "activate-update") event.waitUntil(self.skipWaiting());
});

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (!url.search && publicFiles.includes(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(async cache =>
      (await cache.match(url.pathname)) ?? fetch(request)));
    return;
  }

  if (request.mode === "navigate" && url.pathname.startsWith("/portal/")) {
    event.respondWith(fetch(request, { cache: "no-store" }).catch(async () =>
      (await (await caches.open(cacheName)).match("/portal/offline.html")) ?? Response.error()));
    return;
  }

  if (url.pathname.startsWith("/api/portal/") || url.pathname.startsWith("/portal/")) {
    event.respondWith(fetch(request, { cache: "no-store" }));
  }
});

self.addEventListener("push", event => {
  event.waitUntil(self.registration.showNotification("Portal do aluno", {
    body: "Há uma atualização no portal. Entre para consultar.",
    icon: "/portal/icon-192.png",
    tag: "school-portal-update",
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const destination = new URL("/portal/notifications/", self.location.origin).href;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const portal = windows.find(client => {
      const url = new URL(client.url);
      return url.origin === self.location.origin && url.pathname.startsWith("/portal/");
    });
    if (portal) {
      await portal.navigate(destination);
      await portal.focus();
    } else {
      await self.clients.openWindow(destination);
    }
  })());
});

// Renew only an endpoint owned by the current portal session. Never request
// permission or carry a previous account's subscription into a new session.
self.addEventListener("pushsubscriptionchange", event => {
  event.waitUntil((async () => {
    if (!event.oldSubscription) return;
    const [settingsResponse, identityResponse] = await Promise.all([
      fetch("/api/portal/push/settings", { cache: "no-store" }),
      fetch("/api/portal/auth/me", { cache: "no-store" }),
    ]);
    if (!settingsResponse.ok || !identityResponse.ok) return;
    const settings = await settingsResponse.json();
    const identity = await identityResponse.json();
    const previous = settings.devices.find(device => device.endpoint === event.oldSubscription.endpoint);
    if (!previous || !settings.publicKey || !identity.csrf) return;
    const applicationServerKey = Uint8Array.from(atob(settings.publicKey.replace(/-/g, "+").replace(/_/g, "/")),
      character => character.charCodeAt(0));
    const subscription = event.newSubscription ??
      await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
    const { endpoint, expirationTime, keys } = subscription.toJSON();
    await fetch("/api/portal/push/register", {
      method: "POST", cache: "no-store",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": identity.csrf },
      body: JSON.stringify({ endpoint, expirationTime: expirationTime ?? null, keys, categories: previous.categories }),
    });
  })().catch(() => { /* The user can reactivate push from Minha conta. */ }));
});
