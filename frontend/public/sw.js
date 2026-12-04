const CACHE_VERSION = '__AUDITORIA_SW_VERSION__';
const CACHE_NAME = `psna-auditoria-static-${CACHE_VERSION}`;

function getBasePath() {
  try {
    const scopePath = new URL(self.registration.scope).pathname;
    return scopePath.endsWith('/') ? scopePath : `${scopePath}/`;
  } catch {
    return '/';
  }
}

const STATIC_PUBLIC_FILES = new Set([
  'manifest.webmanifest',
  'offline.html',
  'favicon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'srl.jpg',
  'civil.jpg',
  'shanon.jpg',
  'college-banner.jpg',
  'college-campus.jpg',
  'psna-logo.png',
]);

self.addEventListener('install', (event) => {
  const basePath = getBasePath();
  const precacheUrls = [
    `${basePath}offline.html`,
    `${basePath}manifest.webmanifest`,
    `${basePath}favicon.svg`,
    `${basePath}icons/icon-192.png`,
    `${basePath}icons/icon-512.png`,
    `${basePath}icons/apple-touch-icon.png`,
  ];

  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          precacheUrls.map((url) =>
            cache.add(new Request(url, { cache: 'reload' }))
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('psna-auditoria-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isCacheableStaticResponse(response, relPath) {
  if (!response || response.status !== 200 || response.type !== 'basic') {
    return false;
  }
  const cacheControl = (response.headers.get('cache-control') || '').toLowerCase();
  if (cacheControl.includes('no-store') || cacheControl.includes('private')) {
    return false;
  }
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html') && relPath !== 'offline.html') {
    return false;
  }
  return true;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.headers.has('authorization')) return;

  const basePath = getBasePath();
  if (!url.pathname.startsWith(basePath)) return;

  const relPath = url.pathname.slice(basePath.length);

  // Never intercept or cache API calls, booking records, auth responses, or uploaded posters
  if (
    relPath.startsWith('api/') ||
    relPath === 'api' ||
    relPath.startsWith('uploads/') ||
    url.pathname.includes('/api/') ||
    url.pathname.includes('/uploads/')
  ) {
    return;
  }

  // Navigation requests always go to the network when online to prevent stale bundle hashes,
  // and fall back to the safe institutional offline screen when disconnected.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const offlineUrl = `${basePath}offline.html`;
        const cached = await caches.match(offlineUrl);
        return (
          cached ||
          new Response('Network unavailable. Please reconnect and try again.', {
            status: 503,
            statusText: 'Service Unavailable',
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          })
        );
      })
    );
    return;
  }

  // Immutable hashed Vite build assets (JS/CSS/fonts/images under assets/)
  if (relPath.startsWith('assets/')) {
    event.respondWith(
      caches.match(request).then(async (cached) => {
        if (cached) return cached;
        const networkResponse = await fetch(request);
        if (isCacheableStaticResponse(networkResponse, relPath)) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      })
    );
    return;
  }

  // Safe unhashed public static assets (icons, manifest, offline page, campus venue photos)
  if (STATIC_PUBLIC_FILES.has(relPath)) {
    event.respondWith(
      fetch(request)
        .then(async (networkResponse) => {
          if (isCacheableStaticResponse(networkResponse, relPath)) {
            const cache = await caches.open(CACHE_NAME);
            cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          return cached || Response.error();
        })
    );
  }
});

function resolveActionTargetUrl(rawActionUrl) {
  const basePath = getBasePath();
  const origin = self.location.origin;
  const rel = String(rawActionUrl || '').replace(/^\/+/, '');
  return `${origin}${basePath}${rel}`;
}

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {
      title: 'PSNA Auditorium Update',
      body: event.data ? event.data.text() : 'A booking status update is available.',
    };
  }

  const basePath = getBasePath();
  const title = payload.title || 'PSNA Auditorium Update';
  const body = payload.body || 'Open the application to view booking details.';
  const actionUrl = payload.actionUrl || '/profile';
  const tag = payload.tag || payload.bookingRef || 'psna-auditorium-update';

  const notifOptions = {
    body,
    icon: `${basePath}icons/icon-192.png`,
    badge: `${basePath}icons/icon-192.png`,
    tag,
    renotify: true,
    vibrate: [200, 100, 200],
    data: {
      actionUrl,
      notificationId: payload.notificationId || null,
      bookingRef: payload.bookingRef || null,
    },
  };

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, notifOptions),
      (async () => {
        try {
          if (typeof self.navigator?.setAppBadge === 'function' && typeof payload.unreadCount === 'number') {
            if (payload.unreadCount > 0) {
              await self.navigator.setAppBadge(payload.unreadCount);
            } else if (typeof self.navigator?.clearAppBadge === 'function') {
              await self.navigator.clearAppBadge();
            }
          }
        } catch {
          // Ignore unsupported badge error
        }
      })(),
      self.clients
        .matchAll({ type: 'window', includeUncontrolled: true })
        .then((windowClients) => {
          windowClients.forEach((client) => {
            client.postMessage({
              type: 'PUSH_RECEIVED',
              notificationId: payload.notificationId || null,
              bookingRef: payload.bookingRef || null,
            });
          });
        }),
    ])
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawActionUrl = event.notification?.data?.actionUrl || '/profile';
  const targetUrl = resolveActionTargetUrl(rawActionUrl);
  const basePath = getBasePath();

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (windowClients) => {
        const matchingClient = windowClients.find((c) => {
          try {
            const u = new URL(c.url);
            return u.origin === self.location.origin && u.pathname.startsWith(basePath);
          } catch {
            return false;
          }
        });

        if (matchingClient) {
          await matchingClient.focus();
          matchingClient.postMessage({
            type: 'NOTIFICATION_NAVIGATE',
            actionUrl: rawActionUrl.startsWith('/') ? rawActionUrl : `/${rawActionUrl}`,
          });
          return matchingClient;
        }

        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return null;
      })
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const opts = event.oldSubscription?.options;
        if (!opts || !self.registration?.pushManager) return;
        const newSub = await self.registration.pushManager.subscribe(opts);
        const windowClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        const subJson = newSub.toJSON();
        windowClients.forEach((client) => {
          client.postMessage({
            type: 'PUSH_SUBSCRIPTION_CHANGED',
            subscription: subJson,
          });
        });
      } catch {
        // Re-subscription will occur gracefully on next signed-in session
      }
    })()
  );
});
