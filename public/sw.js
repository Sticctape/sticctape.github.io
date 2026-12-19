/* Streeters service worker.
 * Kept deliberately small: it only exists so order-ready notifications work on Android
 * (which requires registration.showNotification) and so a tap on the alert opens My orders.
 * No caching, so a deploy is never hidden behind a stale copy.
 * Phase 4 will add a `push` handler here for Web Push. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = all.find(c => new URL(c.url).origin === self.location.origin);
    if (existing) {
      await existing.focus();
      return existing.navigate('/orders/').catch(() => {});
    }
    return self.clients.openWindow('/orders/');
  })());
});
