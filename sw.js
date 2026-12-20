// sw.js — caches every app file so the app works offline.
// Set VERSION on every deploy (rules in README → Versions); the page then shows
// "Update ready, tap to reload". The cache prefix stays "shower-tracker-".
const VERSION = "1.11.0";
const CACHE = "shower-tracker-" + VERSION;

const FILES = [
  "./",
  "index.html",
  "styles.css",
  "app.js",
  "config.js",
  "db.js",
  "scoring.js",
  "backup.js",
  "ui.js",
  "guide.js",
  "barcode.js",
  "scanner.js",
  "lookup.js",
  "share.js",
  "scenes.js",
  "views/build.js",
  "views/today.js",
  "views/stats.js",
  "views/badges.js",
  "views/skin.js",
  "views/settings.js",
  "views/gear.js",
  "views/day.js",
  "views/log.js",
  "views/inbox.js",
  "views/wrapped.js",
  "views/shop.js",
  "manifest.webmanifest",
  "icons/apple-touch-icon.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  // No skipWaiting here: the new version waits until the user taps the update bar.
  // cache: "reload" skips Safari's HTTP cache, so a new version never stores old files.
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))));
});

self.addEventListener("activate", (event) => {
  // Remove caches from older versions.
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

// Cache first, network as fallback. Page loads fall back to index.html offline.
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).catch(() =>
        req.mode === "navigate" ? caches.match("index.html") : Response.error()
      );
    })
  );
});
