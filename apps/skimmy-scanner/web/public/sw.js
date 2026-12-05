const CACHE_NAME = 'qr-attendance-record-shell-v2';
const APP_ROOT = new URL('./', self.location.href);
const INDEX_URL = new URL('index.html', APP_ROOT).href;
// Files the app needs offline that are not referenced from index.html.
const PRECACHE_RESOURCES = ['resources/form2-new-template.xlsx', 'resources/form2-template.xlsx'];
const ASSET_TYPES = ['.js', '.css', '.webmanifest', '.json', '.png', '.svg', '.ico', '.woff', '.woff2'];

// Save the app shell, its scripts and styles, and the Form 2 templates on the
// very first visit, so the app (and Form 2 export) works offline right away.
const precacheAll = async cache => {
  await cache.addAll([APP_ROOT.href, INDEX_URL]);
  const extra = PRECACHE_RESOURCES.map(path => new URL(path, APP_ROOT).href);
  try {
    const response = await fetch(INDEX_URL, { cache: 'no-store' });
    if (response.ok) {
      const html = await response.text();
      for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
        const url = new URL(match[1], INDEX_URL);
        const isAsset = ASSET_TYPES.some(type => url.pathname.endsWith(type));
        if (isAsset && url.origin === self.location.origin) extra.push(url.href);
      }
    }
  } catch {
    /* offline during install: the shell is still cached */
  }
  // Only download files that are not saved yet (saves mobile data).
  await Promise.all(
    extra.map(async url => {
      if (await cache.match(url)) return;
      await cache.add(url).catch(() => {});
    })
  );
};

self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await precacheAll(cache);
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(
            key => key.startsWith('qr-attendance-record-') && key !== CACHE_NAME
          )
          .map(key => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request, { ignoreSearch: false });

      if (request.mode === 'navigate') {
        try {
          const fresh = await fetch(request);
          if (fresh && fresh.ok) {
            await cache.put(request, fresh.clone());
            await cache.put(INDEX_URL, fresh.clone());
            precacheAll(cache).catch(() => {});
          }
          return fresh;
        } catch {
          return (
            cached ||
            (await cache.match(INDEX_URL)) ||
            (await cache.match(APP_ROOT.href))
          );
        }
      }

      if (cached) {
        fetch(request)
          .then(response => {
            if (response && response.ok) cache.put(request, response.clone());
          })
          .catch(() => {});
        return cached;
      }

      try {
        const response = await fetch(request);
        if (response && response.ok) await cache.put(request, response.clone());
        return response;
      } catch {
        return new Response(
          'This file is not available offline yet. Connect once to load it, then try again.',
          {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          }
        );
      }
    })()
  );
});
