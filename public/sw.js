/* Free Chat service worker: makes the app installable and opens the right chat
   when a notification is clicked. It deliberately does not cache anything, so
   every visit always gets the latest version of the app. */

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/chats';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        try {
          await client.focus();
        } catch (e) {
          /* focusing can be refused; still navigate */
        }
        client.postMessage({ type: 'fc-open', url });
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
