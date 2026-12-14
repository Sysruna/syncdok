/* SyncDok service worker — shows Web Push handoff notifications. */
/* eslint-disable no-restricted-globals */

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (error) {
    payload = { title: 'SyncDok', body: event.data ? event.data.text() : 'An agent is waiting on you.' };
  }

  const title = payload.title || 'SyncDok';
  const options = {
    body: payload.body || 'An agent is waiting on you.',
    tag: payload.handoffId || 'syncdok-handoff',
    renotify: true,
    requireInteraction: Boolean(payload.secret),
    data: { url: payload.url || '/console' },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/console';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if (client.url.includes('/console') && 'focus' in client) return client.focus();
      }
      return self.clients.openWindow(target);
    }),
  );
});
