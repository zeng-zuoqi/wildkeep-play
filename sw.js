// Stable cache across releases. Only the standalone game page is cached, never a save.
const home = new URL('./', self.registration.scope).href;
const cacheName = 'wildkeep-page:' + home;

async function download() {
  const response = await fetch(home, {cache:'no-store', redirect:'error'});
  if (!response.ok || !response.headers.get('Content-Type')?.includes('text/html'))
    throw new Error('Game unavailable');
  const html = await response.clone().text();
  if (!html.includes('<meta name="wildkeep-version"') || !html.trimEnd().endsWith('</html>'))
    throw new Error('Incomplete game');
  // Storage pressure should never prevent launching an online copy.
  try {
    const cache = await caches.open(cacheName);
    await cache.put(home, response.clone());
  } catch { /* Private browsing or full disk. */ }
  return response;
}

self.addEventListener('install', event => {
  event.waitUntil(download().then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  url.search = '';
  if (event.request.mode !== 'navigate' || ![home, home + 'index.html'].includes(url.href)) return;
  // Wait briefly for the current version. A slow update can finish in the background.
  // Never reload an active battle or replace a working copy with an error page.
  const fresh = download();
  event.waitUntil(fresh.catch(() => {}));
  event.respondWith((async () => {
    const saved = await caches.match(home, {cacheName}).catch(() => null);
    if (!saved) return fresh;
    const timeout = new Promise(resolve => setTimeout(() => resolve(saved), 3000));
    return Promise.race([fresh.catch(() => saved), timeout]);
  })());
});
