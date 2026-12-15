"use strict";
// kingnode wardriver offline support.
//
// Saves the app so it opens without signal:
// - The page itself: network first (so updates arrive whenever there is
//   signal), saved copy when the network is missing or too slow.
// - Leaflet and fonts: saved copy first (their URLs are versioned).
// - OpenStreetMap tiles you have already viewed: network first, saved copy
//   offline. Only viewed tiles are kept (no bulk download), capped in number.
// Anything else (map-server sync, uploads, repeater directory) is never
// cached and goes straight to the network.

const VERSION = "v1";
const APP_CACHE = "wardriver-app-" + VERSION;
const LIB_CACHE = "wardriver-lib-" + VERSION;
const TILE_CACHE = "wardriver-tiles-" + VERSION;
const KEEP = [APP_CACHE, LIB_CACHE, TILE_CACHE];

const PAGE_TIMEOUT_MS = 4000;
const TILE_TIMEOUT_MS = 3000;
const MAX_TILES = 3000;

const LIBRARIES = [
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css",
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const app = await caches.open(APP_CACHE);
    await app.add(new Request("./", {cache: "reload"}));
    const lib = await caches.open(LIB_CACHE);
    // Libraries are best-effort: a failure here must not block install.
    await Promise.all(LIBRARIES.map(url =>
      fetch(url, {mode: "cors"}).then(r => r.ok && lib.put(url, r)).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("wardriver-") && !KEEP.includes(name)) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(value => { clearTimeout(timer); resolve(value); },
      error => { clearTimeout(timer); reject(error); });
  });
}

async function networkFirst(request, cacheName, timeoutMs, cacheKey = request) {
  const cache = await caches.open(cacheName);
  const network = fetch(request).then(response => {
    if (response.ok || response.type === "opaque") cache.put(cacheKey, response.clone());
    return response;
  });
  try {
    return await withTimeout(network, timeoutMs);
  } catch (error) {
    const saved = await cache.match(cacheKey);
    if (saved) {
      network.catch(() => {}); // let a slow response still refresh the cache
      return saved;
    }
    return network; // nothing saved: wait for the network after all
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok || response.type === "opaque") cache.put(request, response.clone());
  return response;
}

let trimming = false;
let tilesSinceTrim = 0;
async function trimTiles() {
  if (trimming || ++tilesSinceTrim < 50) return;
  tilesSinceTrim = 0;
  trimming = true;
  try {
    const cache = await caches.open(TILE_CACHE);
    const keys = await cache.keys();
    // Oldest entries come first; drop them once over the cap.
    for (const key of keys.slice(0, Math.max(0, keys.length - MAX_TILES))) await cache.delete(key);
  } finally {
    trimming = false;
  }
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // The app page (any navigation within this site, e.g. "/" or "/index.html").
  if (request.mode === "navigate" && url.origin === self.location.origin) {
    // The main page is saved under one key whether opened as "/" or "/index.html".
    const scope = new URL(self.registration.scope);
    const isApp = url.pathname === scope.pathname || url.pathname === scope.pathname + "index.html";
    event.respondWith(networkFirst(request, APP_CACHE, PAGE_TIMEOUT_MS, isApp ? "./" : request));
    return;
  }
  if (url.origin === self.location.origin && url.pathname.endsWith("/sw.js")) return;

  if (url.hostname === "unpkg.com" || url.hostname === "fonts.googleapis.com" ||
      url.hostname === "fonts.gstatic.com") {
    event.respondWith(cacheFirst(request, LIB_CACHE));
    return;
  }

  if (url.hostname.endsWith("tile.openstreetmap.org")) {
    const response = networkFirst(request, TILE_CACHE, TILE_TIMEOUT_MS);
    event.respondWith(response);
    event.waitUntil(response.then(trimTiles, () => {}));
  }
  // Everything else is left to the network.
});
