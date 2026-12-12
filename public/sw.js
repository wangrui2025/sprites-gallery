const CACHE_VERSION = 'v3';
const CACHE_NAME = `sprites-gallery-${CACHE_VERSION}`;
const STATIC_ASSETS = [
  '/sprites-gallery/',
  '/sprites-gallery/favicons/icon-192x192.png',
  '/sprites-gallery/favicons/icon-32x32.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith('sprites-gallery-') && key !== CACHE_NAME).map((key) => caches.delete(key)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin ||
      !url.pathname.startsWith('/sprites-gallery/')) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(event.request);
    // Revalidate documents so a deployment can update the referenced assets.
    if (cached && event.request.mode !== 'navigate') return cached;
    let response;
    try {
      response = await fetch(event.request);
    } catch (error) {
      if (cached) return cached;
      throw error;
    }
    if (response.status === 200 && response.type === 'basic') {
      try { await cache.put(event.request, response.clone()); }
      catch { /* Storage limits should not hide a successful response. */ }
    }
    return response;
  })());
});
