const offlineCache = "seatrelist-app-v3";
const offlineRoutes = [
  "/app", "/events", "/app.js", "/checkout.js", "/organizer.js", "/qr.js", "/styles.css", "/product.css", "/theme.js",
  "/assets/seatrelist.svg", "/assets/seatrelist.png", "/assets/icons.svg", "/assets/qday.svg", "/assets/usd8.png",
  "/fonts/figtree.woff2", "/fonts/geist-mono.woff2",
];
const offlinePaths = new Set([...offlineRoutes, "/app/"]);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(offlineCache).then((cache) => cache.addAll(offlineRoutes)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(Promise.all(["seatrelay-app-v1", "seatrelist-app-v1", "seatrelist-app-v2"].map((key) => caches.delete(key)))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin || !offlinePaths.has(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(offlineCache);
    const key = url.pathname === "/app/" ? "/app" : url.pathname;
    try {
      const response = await fetch(event.request);
      if (response.ok) await cache.put(key, response.clone());
      return response;
    } catch {
      return await cache.match(key) ?? Response.error();
    }
  })());
});

self.addEventListener("push", (event) => {
  const offer = event.data?.json();
  if (!offer || Date.now() / 1000 >= offer.expiresAt) return;
  const url = new URL(offer.url, self.location.origin);
  if (url.origin !== self.location.origin || url.pathname !== "/app") return;
  const title = offer.purchasedTicket ? "Standby purchased your ticket" : "Your SeatRelist offer is ready";
  event.waitUntil(self.registration.showNotification(title, {
    body: offer.purchasedTicket ? `${offer.event} · Ticket #${offer.purchasedTicket}` :
      `${offer.event} · Expires ${new Date(offer.expiresAt * 1000).toLocaleTimeString()}`,
    tag: offer.tag,
    data: { url: url.href },
    icon: "/assets/seatrelist.png",
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url;
  if (url && new URL(url).origin === self.location.origin) event.waitUntil(self.clients.openWindow(url));
});
