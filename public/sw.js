/* SayHlo service worker: makes the app installable, shows notifications (also while the
   app is closed, through Web Push) and opens the right chat when one is clicked.
   It deliberately does not cache anything, so every visit always gets the latest version
   of the app.

   Both the open app (postMessage 'fc-show') and the push service send notifications here,
   so they look the same and a message announced by both only alerts once. */

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

const ICON = '/icon-192.png';
const BADGE = '/badge-96.png';
/** lines of text shown when several messages from one chat are grouped */
const MAX_LINES = 5;
/** a quick burst of messages updates the notification quietly instead of alerting for each one */
const QUIET_MS = 4000;

async function appWindows() {
  const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  return all.filter((c) => {
    try {
      return new URL(c.url).origin === self.location.origin;
    } catch (e) {
      return false;
    }
  });
}

/**
 * A chat message. One notification per chat: further messages are added to it
 * ("Ana · 3 new messages") instead of piling up.
 * n: { conv, id, chat, sender, group, text (null = hide the text), icon, url, ts, markRead }
 */
async function showMessage(n) {
  const tag = n.conv;
  const [existing] = await self.registration.getNotifications({ tag });
  const prev = existing && existing.data && existing.data.conv === n.conv ? existing.data : null;
  // already on screen: the open app and a push both announced it
  if (prev && Array.isArray(prev.ids) && prev.ids.includes(n.id)) return;

  const hidden = n.text == null;
  const line = n.group && n.sender ? `${n.sender}: ${n.text}` : n.text;
  const count = (prev ? prev.count || 1 : 0) + 1;
  const lines = hidden ? [] : [...((prev && prev.lines) || []), line].slice(-MAX_LINES);
  const now = Date.now();
  const alert = !prev || now - (prev.alertedAt || 0) > QUIET_MS;

  let title;
  let body;
  if (count === 1) {
    title = n.group ? `${n.sender} · ${n.chat}` : n.chat;
    body = hidden ? 'New message' : n.text;
  } else {
    title = `${n.chat} · ${count} new messages`;
    body = hidden ? `${count} new messages` : (count > lines.length ? '…\n' : '') + lines.join('\n');
  }

  await self.registration.showNotification(title, {
    body,
    tag,
    icon: n.icon || ICON,
    badge: BADGE,
    timestamp: n.ts || now,
    renotify: Boolean(prev) && alert,
    silent: false,
    actions: n.markRead ? [{ action: 'read', title: 'Mark as read' }] : [],
    data: {
      conv: n.conv,
      url: n.url || `/chats/${n.conv}`,
      ids: [...((prev && prev.ids) || []), n.id].slice(-40),
      lines,
      count,
      alertedAt: alert ? now : prev.alertedAt,
    },
  });
}

/** Anything else: a message request, a test, … n: { tag, title, body, icon, url, ts } */
function showNotice(n) {
  return self.registration.showNotification(n.title || 'SayHlo', {
    body: n.body || '',
    tag: n.tag || undefined,
    icon: n.icon || ICON,
    badge: BADGE,
    timestamp: n.ts || Date.now(),
    renotify: Boolean(n.tag),
    data: { url: n.url || '/chats' },
  });
}

function show(n) {
  return n && n.kind === 'message' && n.conv && n.id ? showMessage(n) : showNotice(n || {});
}

// from the open app
self.addEventListener('message', (event) => {
  const d = event.data;
  if (d && d.type === 'fc-show' && d.n) event.waitUntil(show(d.n));
});

// from the push service (fc-push Edge Function)
self.addEventListener('push', (event) => {
  let n = null;
  try {
    n = event.data ? event.data.json() : null;
  } catch (e) {
    n = null;
  }
  event.waitUntil(
    (async () => {
      if (n && typeof n.badge === 'number' && self.navigator.setAppBadge) {
        try {
          await (n.badge > 0 ? self.navigator.setAppBadge(n.badge) : self.navigator.clearAppBadge());
        } catch (e) {
          /* badges not supported */
        }
      }
      // someone is looking at the app right now: it shows the message itself
      const windows = await appWindows();
      if (windows.some((c) => c.focused && c.visibilityState === 'visible')) return;
      await show(n || { title: 'New message', body: 'Open SayHlo to read it', tag: 'fc-generic' });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  const notification = event.notification;
  const data = notification.data || {};
  notification.close();
  event.waitUntil(
    (async () => {
      const windows = await appWindows();
      if (event.action === 'read' && data.conv && windows.length > 0) {
        windows[0].postMessage({ type: 'fc-read', conv: data.conv });
        return;
      }
      const url = data.url || '/chats';
      const target = windows.find((c) => c.focused) || windows.find((c) => c.visibilityState === 'visible') || windows[0];
      if (target) {
        try {
          await target.focus();
        } catch (e) {
          /* focusing can be refused; still navigate */
        }
        target.postMessage({ type: 'fc-open', url });
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});

// the browser renewed the push subscription: the app saves the new one when it next runs
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(appWindows().then((windows) => windows.forEach((c) => c.postMessage({ type: 'fc-push-resync' }))));
});
