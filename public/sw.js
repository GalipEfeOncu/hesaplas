const CACHE_NAME = "hesaplas-shell-v3";
const SHELL_ASSETS = ["/hesaplas-wordmark.svg", "/icon.svg", "/icon-192.png", "/icon-512.png", "/icon-maskable.png", "/apple-icon.png"];
const APP_SHELL = ["/offline.html", ...SHELL_ASSETS];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(
    APP_SHELL.map((path) => new Request(path, { cache: "reload" })),
  )));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => (key.startsWith("ev-hesap-shell-") || key.startsWith("hesaplas-shell-")) && key !== CACHE_NAME)
        .map((key) => caches.delete(key)),
    )),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;

  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request).catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match("/offline.html")) || Response.error();
    }));
  } else if (SHELL_ASSETS.includes(url.pathname)) {
    event.respondWith(caches.open(CACHE_NAME).then(async (cache) =>
      (await cache.match(url.pathname)) || fetch(event.request),
    ));
  }
});

self.addEventListener("push", (event) => {
  let message = {};
  try { message = event.data?.json() ?? {}; } catch { /* Browsers require a notification for every push. */ }
  event.waitUntil(self.registration.showNotification(message.title || "Hesaplaş", {
    body: message.body || "Ev hesabında bir gelişme var.",
    icon: "/icon-192.png",
    lang: "tr",
    data: { url: message.url },
    // A newer message of the same kind replaces the older one.
    ...(message.tag && { tag: message.tag, renotify: true }),
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/dashboard", self.location.origin);
  const target = url.origin === self.location.origin ? url.href : new URL("/dashboard", self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = windows.find((client) => client.url === target) ?? windows[0];
    if (!open) return self.clients.openWindow(target);
    await open.focus().catch(() => undefined);
    // The page is already there, perhaps with a form open, so it only reads its records again.
    if (open.url === target) open.postMessage("household-changed");
    // A window this worker does not control cannot be moved to another page.
    else await open.navigate(target).catch(() => self.clients.openWindow(target));
  })());
});
