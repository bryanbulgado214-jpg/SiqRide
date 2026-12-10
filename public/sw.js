/* SiqRide service worker.
 *
 * Deliberately small: pages and data always come from the network, so bookings,
 * payments and chats are never shown out of date. It only
 *   - keeps an "You're offline" page (and the files it needs) for when the
 *     signal drops, which happens a lot around the island, and
 *   - keeps Next's versioned files (/_next/static, never change once built) and
 *     the app icons so repeat visits load faster.
 * Bump VERSION when the offline page changes.
 */
const VERSION = "v1";
const SHELL = `siqride-shell-${VERSION}`;
const STATIC = "siqride-static";
const OFFLINE_URL = "/offline";
const MAX_STATIC = 200;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      const res = await fetch(OFFLINE_URL, { cache: "reload" });
      if (!res.ok) throw new Error("Offline page unavailable");
      const html = await res.clone().text();
      await cache.put(OFFLINE_URL, res);
      // The CSS, scripts and fonts the offline page uses
      const assets = [...new Set(html.match(/\/_next\/static\/[^"'\s)]+/g) || [])];
      await Promise.all(assets.map((url) => cache.add(url).catch(() => {})));
      await cache.addAll(["/icons/icon-192.png"]).catch(() => {});
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k.startsWith("siqride-shell-") && k !== SHELL).map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

async function trimStatic() {
  const cache = await caches.open(STATIC);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_STATIC)).map((k) => cache.delete(k)));
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Supabase, map tiles: straight to the network

  // Pages: always the network; the offline page only when there's no connection
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => (await caches.match(OFFLINE_URL)) || Response.error())
    );
    return;
  }

  // Versioned build files and app icons: cache first
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        const res = await fetch(request);
        if (res.ok) {
          const cache = await caches.open(STATIC);
          await cache.put(request, res.clone());
          trimStatic();
        }
        return res;
      })()
    );
  }
});
