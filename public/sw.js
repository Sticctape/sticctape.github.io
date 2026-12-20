/* Streeters service worker.
 * Kept deliberately small: it shows Web Push alerts for the guest's tab (drink ready, declined, a question
 * from the bartender), makes in-page notifications work on Android (which requires
 * registration.showNotification), and opens My tab when an alert is tapped.
 * No caching, so a deploy is never hidden behind a stale copy. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

// Only ever open pages on this site ("//evil.example" also starts with "/"), else My tab.
function safeUrl(url) {
  try {
    if (typeof url !== 'string' || !url) return '/orders/';
    const u = new URL(url, self.location.origin);
    return u.origin === self.location.origin ? u.href : '/orders/';
  } catch {
    return '/orders/';
  }
}

// Payload: JSON { title, body, url?, tag? } (POS v2) or the older { title, body, order }.
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : '' }; }
  const title = typeof data.title === 'string' && data.title ? data.title : 'Streeters';
  const url = safeUrl(data.url);
  event.waitUntil(self.registration.showNotification(title, {
    body: typeof data.body === 'string' ? data.body : '',
    icon: '/brand/icon-192.png',
    badge: '/brand/favicon-32.png',
    tag: typeof data.tag === 'string' ? data.tag : (data.item && data.item.id) || 'streeters-tab',
    renotify: true,
    vibrate: [140, 80, 140],
    data: { url },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = safeUrl(event.notification.data && event.notification.data.url);
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = all.find(c => new URL(c.url).origin === self.location.origin);
    if (existing) {
      await existing.focus();
      return existing.navigate(target).catch(() => {});
    }
    return self.clients.openWindow(target);
  })());
});
