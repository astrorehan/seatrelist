const offlineCache = "seatrelist-app-v11";
const offlineRoutes = [
  "/app", "/events", "/app.js", "/replay.js", "/scalper-lab.js", "/checkout.js", "/poster.js", "/organizer.js", "/qr.js", "/styles.css", "/product.css", "/theme.js",
  "/hints.js", "/navigation.css", "/navigation.js",
  "/assets/seatrelist.svg", "/assets/seatrelist.png", "/assets/icons.svg", "/assets/qday.svg", "/assets/qday-wordmark.svg", "/assets/usd8.png",
  "/fonts/figtree.woff2", "/fonts/geist-mono.woff2",
  "/demo-proof.json", "/standby-proof.json",
];
const offlinePaths = new Set([...offlineRoutes, "/app/"]);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(offlineCache).then((cache) => cache.addAll(offlineRoutes)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(Promise.all(["seatrelay-app-v1", "seatrelist-app-v1", "seatrelist-app-v2", "seatrelist-app-v3", "seatrelist-app-v4", "seatrelist-app-v5", "seatrelist-app-v6", "seatrelist-app-v7", "seatrelist-app-v8", "seatrelist-app-v9", "seatrelist-app-v10"].map((key) => caches.delete(key)))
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
  const expiry = new Date(offer.expiresAt * 1000).toLocaleTimeString();
  const title = offer.purchasedTicket ? "Standby purchased · open My tickets" : `Offer ready · pay by ${expiry}`;
  const wallet = typeof offer.wallet === "string" ? ` · Wallet ${offer.wallet.slice(0, 8)}…${offer.wallet.slice(-4)}` : "";
  const details = offer.purchasedTicket ? `Ticket #${offer.purchasedTicket}` : "Open Check status to pay";
  event.waitUntil(self.registration.showNotification(title, {
    body: `${offer.event} · ${details}${wallet}`,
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
