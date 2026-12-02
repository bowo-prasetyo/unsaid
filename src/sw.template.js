/* Service worker template. vite.config.ts fills in the cache name and file list at build time. */
const CACHE = '__CACHE_NAME__';
const PREFIX = '__CACHE_PREFIX__';
const PRECACHE = __PRECACHE__;
/** The app shell, served for any page that is not cached. */
const SHELL = __SHELL__;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // Network first, so a new deploy shows up at once; every pre-rendered page is cached for offline use.
    event.respondWith(
      fetch(request).catch(async () => (await caches.match(request, { cacheName: CACHE, ignoreSearch: true })) ?? caches.match(SHELL, { cacheName: CACHE })),
    );
    return;
  }
  // ignoreVary: module scripts are CORS requests and servers often send "Vary: Origin",
  // which would otherwise make every precached script miss.
  event.respondWith(caches.match(request, { cacheName: CACHE, ignoreVary: true }).then((hit) => hit ?? fetch(request)));
});
