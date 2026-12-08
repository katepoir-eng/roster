// Added to the app's service worker: shows phone notifications.
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data.json(); } catch (e) {}
  event.waitUntil(self.registration.showNotification(data.title || 'Roster', {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: { link: data.link || '/' },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const link = event.notification.data?.link || '/';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async windows => {
    if (windows.length) {
      await windows[0].focus();
      return windows[0].navigate?.(link);
    }
    return self.clients.openWindow(link);
  }));
});
