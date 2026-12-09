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
