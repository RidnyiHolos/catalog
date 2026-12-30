const version = '__CATALOG_VERSION__';
const scope = new URL(self.registration.scope);
const cachePrefix = `rh-catalog:${scope.pathname}:`;
const cacheName = cachePrefix + version;
const shellUrl = scope.href;
const navigationTimeout = 1000;
const shellAssets = ['styles.css', 'app.mjs', 'search.mjs', 'anime-page.mjs', 'games.mjs', 'ranobe.mjs', 'data/catalog.json',
  'wrapped/page.mjs', 'wrapped/stats.mjs', 'wrapped/card.mjs', 'wrapped/genre.mjs', 'wrapped/picker.mjs', 'wrapped/share.mjs', 'data/wrapped-2026.json']
  .map(file => new URL(`${file}?v=${version}`, scope).href);
shellAssets.push(...[26, 52, 78].map(size => new URL(`assets/icons/telegram-localization-${size}.webp`, scope).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([new Request(shellUrl, { cache: 'reload' }), ...shellAssets]);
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
  const cache = await caches.open(cacheName);
  const shell = await cache.match(shellUrl);
  if (!shell) return fetch(request);

  let timer;
  let disconnected = false;
  const reconnecting = new URL(request.url).searchParams.has('rh-reconnect');
  try {
    const deadline = new Promise(resolve => { timer = setTimeout(resolve, reconnecting ? 5000 : navigationTimeout); });
    const response = await Promise.race([fetch(request), deadline]);
    if (response && response.status < 500) return response;
  } catch {
    disconnected = true;
  } finally {
    clearTimeout(timer);
  }
  const html = (await shell.text())
    .replace('<base href="./">', () => `<base href="${scope.href}">`)
    .replace('<html lang="uk">', `<html lang="uk" data-cached-shell${disconnected || reconnecting ? ' data-offline' : ''}>`)
    .replace(/^  <link rel="preload" as="image"[^\n]+\n/gmu, '');
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(scope.href)) return;
  if (request.mode === 'navigate') {
    const path = new URL(request.url).pathname.slice(scope.pathname.length);
    if (path === '' || path === 'index.html' || path.startsWith('anime/') || path === 'games' || path.startsWith('games/') || path === 'ranobe' || path.startsWith('ranobe/')) event.respondWith(navigate(request));
  } else if (shellAssets.includes(request.url)) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match(request)) ?? fetch(request);
    })());
  }
});
