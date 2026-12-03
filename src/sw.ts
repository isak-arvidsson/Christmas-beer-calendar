import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, precacheAndRoute, type PrecacheEntry } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

interface SWClient {
  url: string;
  focused?: boolean;
  focus?: () => Promise<SWClient>;
  navigate?: (url: string) => Promise<SWClient | null>;
  postMessage: (message: unknown) => void;
}

interface SWClients {
  matchAll: (options?: { type?: 'window' | 'worker' | 'sharedworker' | 'all'; includeUncontrolled?: boolean }) => Promise<SWClient[]>;
  openWindow: (url: string) => Promise<SWClient | null>;
}

interface SWPushEvent extends Event {
  data: {
    json: () => unknown;
    text: () => string;
  } | null;
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SWNotificationEvent extends Event {
  notification: Notification & { data?: { url?: string; day?: number } };
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SWScope {
  __WB_MANIFEST: Array<PrecacheEntry | string>;
  skipWaiting: () => Promise<void>;
  registration: ServiceWorkerRegistration;
  clients: SWClients;
  location: Location;
  addEventListener: {
    (type: 'push', listener: (event: SWPushEvent) => void): void;
    (type: 'notificationclick', listener: (event: SWNotificationEvent) => void): void;
    (type: string, listener: EventListenerOrEventListenerObject): void;
  };
}

declare global {
  interface Window {
    __WB_MANIFEST: Array<PrecacheEntry | string>;
  }
}

const sw = self as unknown as SWScope;

sw.skipWaiting();
clientsClaim();

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// Cache Google Fonts stylesheets
registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  })
);

// Cache Google Fonts webfont files
registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  })
);

// Cache Systembolaget product images
registerRoute(
  ({ url }) => url.origin === 'https://product-cdn.systembolaget.se',
  new CacheFirst({
    cacheName: 'systembolaget-images-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 40,
        maxAgeSeconds: 60 * 60 * 24 * 30,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  })
);

interface PushPayload {
  title?: string;
  body?: string;
  day?: number;
  url?: string;
  tag?: string;
}

// Handle incoming Web Push notifications
sw.addEventListener('push', (event: SWPushEvent) => {
  let payload: PushPayload = {};

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = parsed as PushPayload;
      }
    } catch {
      payload = { body: event.data.text() };
    }
  }

  const title = payload.title || 'Julölskalendern';
  const body = payload.body || 'Någon i gruppen har precis betygsatt en lucka!';
  const day = typeof payload.day === 'number' && payload.day >= 1 && payload.day <= 24 ? payload.day : undefined;
  const targetUrl =
    typeof payload.url === 'string' && payload.url.startsWith('/')
      ? payload.url
      : day
      ? `/?day=${day}`
      : '/';

  const options: NotificationOptions = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.tag || (day ? `julol-day-${day}` : 'julol-update'),
    data: {
      url: targetUrl,
      day,
    },
  };

  event.waitUntil(sw.registration.showNotification(title, options));
});

// Focus an open app window or open a new one directly on the notified hatch day
sw.addEventListener('notificationclick', (event: SWNotificationEvent) => {
  event.notification.close();

  const data = event.notification.data || {};
  const day = typeof data.day === 'number' && data.day >= 1 && data.day <= 24 ? data.day : undefined;
  const relativeUrl =
    typeof data.url === 'string' && data.url.startsWith('/')
      ? data.url
      : day
      ? `/?day=${day}`
      : '/';
  const absoluteUrl = new URL(relativeUrl, sw.location.origin).href;

  event.waitUntil(
    sw.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(sw.location.origin)) {
            if (day) {
              client.postMessage({ type: 'OPEN_DAY', day });
            }
            if (client.focus) {
              await client.focus();
            }
            return;
          }
        }
        return sw.clients.openWindow(absoluteUrl);
      })
  );
});
