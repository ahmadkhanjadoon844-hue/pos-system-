const CACHE_NAME = "meridian-pos-shell-v1";
const POS_URL = new URL("/pos", self.location.origin).href;

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key.startsWith("meridian-pos-shell-") && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "CACHE_POS_SHELL") {
    event.waitUntil(
      fetch(POS_URL, { credentials: "include", cache: "no-store" }).then(async (response) => {
        if (!response.ok) return;
        const cache = await caches.open(CACHE_NAME);
        const shell = await response.clone().text();
        await cache.put(POS_URL, response);
        const assets = Array.from(new Set(shell.match(/\/_next\/static\/[^"'\\\s]+/g) ?? []));
        const results = await Promise.allSettled(
          assets.map(async (asset) => {
            const url = new URL(asset, self.location.origin);
            const assetResponse = await fetch(url);
            if (assetResponse.ok) await cache.put(url.href, assetResponse);
          }),
        );
        if (results.some((result) => result.status === "rejected")) {
          console.error("Some POS app-shell assets could not be cached for offline use");
        }
      }),
    );
  } else if (event.data?.type === "CLEAR_POS_SHELL") {
    event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.delete(POS_URL)));
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) {
    return;
  }

  if (request.mode === "navigate") {
    if (url.pathname !== "/pos") return;
    event.respondWith(
      fetch(request).then(async (response) => {
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          try {
            await cache.put(POS_URL, response.clone());
          } catch (error) {
            console.error("Unable to cache the POS app shell", error);
          }
        }
        return response;
      }).catch(async () => {
        const cached = await caches.match(POS_URL);
        if (cached) return cached;
        return new Response("Open the POS while online once to enable offline checkout.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        try {
          const response = await fetch(request);
          if (response.ok) {
            void cache.put(request, response.clone()).catch((error) => {
              console.error("Unable to cache a POS app asset", error);
            });
          }
          return response;
        } catch (error) {
          if (cached) return cached;
          throw error;
        }
      }),
    );
  }
});
