const version = '__CATALOG_VERSION__';
const scope = new URL(self.registration.scope);
const cachePrefix = `rh-catalog:${scope.pathname}:`;
const cacheName = cachePrefix + version;
const catalogUrl = new URL('data/catalog.json', scope).href;
const shellUrl = scope.href;
const shellAssets = ['styles.css', 'app.mjs', 'search.mjs', 'anime-page.mjs']
  .map(file => new URL(`${file}?v=${version}`, scope).href);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([shellUrl, catalogUrl, ...shellAssets].map(url => new Request(url, { cache: 'reload' })));
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(cachePrefix) && key !== cacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function navigate(request) {
  try {
    const response = await fetch(request);
    if (response.status < 500) return response;
  } catch {
    // Serve the saved app shell when the network is unavailable.
  }
  const cache = await caches.open(cacheName);
  const shell = await cache.match(shellUrl);
  if (!shell) return Response.error();
  const html = (await shell.text()).replace('<base href="./">', () => `<base href="${scope.href}">`);
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

async function catalog(request) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok && response.headers.get('Content-Type')?.includes('application/json')) {
      const data = await response.clone().json();
      if (Array.isArray(data.anime) && Array.isArray(data.people)) {
        await cache.put(catalogUrl, response.clone()).catch(() => {});
        return response;
      }
    }
  } catch {
    // Keep the last usable catalog if a request or its JSON fails.
  }
  const saved = await cache.match(catalogUrl);
  if (!saved) return Response.error();
  return new Response(saved.body, {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Catalog-Offline': '1' },
  });
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(scope.href)) return;
  if (request.mode === 'navigate') {
    const path = new URL(request.url).pathname.slice(scope.pathname.length);
    if (path === '' || path === 'index.html' || path.startsWith('anime/')) event.respondWith(navigate(request));
  } else if (request.url === catalogUrl) {
    event.respondWith(catalog(request));
  } else if (shellAssets.includes(request.url)) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match(request)) ?? fetch(request);
    })());
  }
});
