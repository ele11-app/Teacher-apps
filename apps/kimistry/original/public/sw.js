const CACHE_NAME = 'kimistry-offline-v22';
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/src/main.ts',
  '/src/styles.css',
  '/src/aufbau-snake.ts',
  '/src/aufbau-snake.css',
  '/src/build-atom.ts',
  '/src/build-atom.css',
  '/rutherford.html',
  '/bohr.html',
  '/plum-pudding.html',
  '/quantum.html',
  '/src/elements.txt?raw',
  '/resources/app-icon.png',
  '/resources/game-background.jpg',
  '/resources/snake-head.png',
  '/resources/history-antoine-lavoisier.jpg',
  '/resources/history-johann-dobereiner.jpg',
  '/resources/history-chancourtois.jpg',
  '/resources/history-john-newlands.jpg',
  '/resources/history-julius-lothar-meyer.jpg',
  '/resources/history-dmitri-mendeleev.jpg',
  '/resources/history-william-ramsay.jpg',
  '/resources/history-henry-moseley.jpg',
  '/resources/history-glenn-seaborg.jpg',
  '/resources/creator-kim-amor.jpg'
];
const OFFLINE_ASSETS = [
  'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js',
  'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js',
];
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);
    await Promise.all(OFFLINE_ASSETS.map(async url => {
      try {
        const request = new Request(url, { mode: 'no-cors' });
        const response = await fetch(request);
        if (response && (response.ok || response.type === 'opaque')) {
          await cache.put(url, response.clone());
          if (response.url && response.url !== url) {
            await cache.put(response.url, response.clone());
          }
        }
      } catch (error) {
        // A blocked third-party portrait must not prevent the app shell installing.
      }
    }));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const isLocal = url.origin === self.location.origin;
  const isHistoryPortrait = url.hostname === 'commons.wikimedia.org' &&
    url.pathname.startsWith('/wiki/Special:FilePath/');
  const isOfflineAsset = OFFLINE_ASSETS.includes(url.href) || isHistoryPortrait;
  if (!isLocal && !isOfflineAsset) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(url.href, { ignoreVary: true });
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && (response.ok || response.type === 'opaque')) {
        await cache.put(url.href, response.clone());
        if (response.url && response.url !== url.href) {
          await cache.put(response.url, response.clone());
        }
      }
      return response;
    } catch (error) {
      if (request.mode === 'navigate') {
        const fallback = await cache.match('/index.html') || await cache.match('/');
        if (fallback) return fallback;
      }
      return new Response('This resource is not available offline. Reconnect once to download missing app files.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});
