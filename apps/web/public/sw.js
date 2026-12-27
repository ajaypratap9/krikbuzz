const CACHE_NAME = 'krikbuzz-shell-v3';
const API_CACHE_NAME = 'krikbuzz-api-v1';
const SHELL_ASSETS = ['/', '/index.html', '/favicon.svg', '/brand/krikbuzz-logo.svg', '/manifest.webmanifest', '/brand/ground.webp', '/brand/ball.webp', '/brand/icon-192.png', '/brand/icon-512.png'];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).catch(() => undefined),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('krikbuzz-shell-') && k !== CACHE_NAME)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.pathname.startsWith('/ws') || url.pathname.startsWith('/api/push/')) return;
  // Let Vite handle HMR and development modules without stale shell responses.
  if (url.port === '5173' && (url.pathname.startsWith('/src/') ||
      url.pathname.startsWith('/@') || url.pathname.startsWith('/node_modules/') ||
      req.mode === 'navigate' || url.pathname === '/favicon.svg' ||
      url.pathname.startsWith('/brand/'))) return;

  // Network-first with stale cache fallback for GET /api/* match & scorecard data
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(API_CACHE_NAME).then((c) => c.put(req, clone)).catch(() => undefined);
          }
          return res;
        })
        .catch(() => caches.match(req)),
    );
    return;
  }

  // App shell stale-while-revalidate
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res.ok && url.origin === self.location.origin) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => undefined);
          }
          return res;
        })
        .catch(() => cached || caches.match('/index.html'));
      return cached || network;
    }),
  );
});

// Web Push Wicket Notifications
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Krikbuzz Live Alert',
    body: 'New match highlight!',
    url: '/',
  };
  try {
    if (event.data) {
      payload = { ...payload, ...event.data.json() };
    }
  } catch {
    // Use defaults
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/brand/icon-192.png',
      badge: '/favicon.svg',
      tag: `krikbuzz-wicket-${payload.matchId}-${payload.cycle}-${payload.seq || 'live'}`,
      renotify: true,
      data: { matchId: payload.matchId || 'demo' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const matchId = event.notification.data?.matchId || 'demo';
  const targetUrl = new URL('/', self.location.origin);
  targetUrl.searchParams.set('match', matchId);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        const url = new URL(client.url);
        if (url.pathname === '/' && (url.searchParams.get('match') || 'demo') === matchId) {
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl.href);
    }),
  );
});
