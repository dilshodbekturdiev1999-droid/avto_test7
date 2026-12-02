// Keeps the road-sign pictures in the browser, so they show at once on the next visit.
// Only /offline/images/signs/ is handled; every other request goes to the network as usual.
const CACHE = 'signs-v1';
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !new URL(request.url).pathname.startsWith('/offline/images/signs/')) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const saved = await cache.match(request);
      if (saved) return saved;
      const res = await fetch(request);
      if (res.ok) cache.put(request, res.clone());
      return res;
    }),
  );
});
