// MARMARA PULSE — çevrimdışı uygulama kabuğu ve bildirim tıklama/aksiyonları.
const CACHE_NAME = 'marmara-pulse-shell-v2.3.0';
const SHELL_URLS = ['/', '/laboratory.html', '/sensor.html', '/manifest.json', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.allSettled(SHELL_URLS.map(async url => {
      const response = await fetch(url, { cache: 'reload' });
      if (response.ok) await cache.put(url, response);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('marmara-pulse-shell-') && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Canlı katalog, sağlık uçları, arşiv sorguları ve SSE her zaman ağdan alınır.
  if (url.pathname !== '/' && url.pathname !== '/index.html' && !['/manifest.json', '/icon-192.png', '/icon-512.png'].includes(url.pathname)) return;

  if (request.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const fresh = await fetch(request);
        if (fresh.ok) await cache.put('/', fresh.clone());
        return fresh;
      } catch {
        return (await cache.match('/')) || new Response('Marmara Pulse çevrimdışı. Uygulama kabuğu henüz önbelleğe alınmamış; internet bağlantısı kurup yeniden deneyin.', {
          status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const fresh = await fetch(request);
      if (fresh.ok) await cache.put(request, fresh.clone());
      return fresh;
    } catch { return new Response('', { status: 504, statusText: 'Offline' }); }
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const targetUrl = event.notification.data?.url || '/#canli';
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const target = wins.find(w => 'focus' in w);
    if (target) {
      try { await target.focus(); } catch {}
      try { if ('navigate' in target) await target.navigate(targetUrl); } catch {}
    } else {
      await self.clients.openWindow(targetUrl);
    }
  })());
});

self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch {}
  event.waitUntil(self.registration.showNotification(data.title || 'MARMARA PULSE', {
    body: data.body || 'Yeni deprem bilgisi mevcut.', tag: data.tag || 'marmara-pulse', renotify: true,
    icon: '/icon-192.png', badge: '/icon-192.png', vibrate: [220, 90, 220, 90, 380],
    data: { url: data.url || '/#canli' }, actions: [{ action: 'open', title: 'Haritayı aç' }]
  }));
});
