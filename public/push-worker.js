self.addEventListener('push', event => {
  let reminder;
  try { reminder = event.data?.json(); } catch { return; }
  if (!reminder || typeof reminder.title !== 'string' || typeof reminder.body !== 'string') return;
  event.waitUntil(self.registration.showNotification(reminder.title, {
    body: reminder.body,
    icon: '/icons/ledger-mark-192.png',
    tag: typeof reminder.id === 'string' ? reminder.id : 'si-ledger',
    data: { kind: reminder.kind === 'cheque' ? 'cheque' : 'profit' },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL(event.notification.data?.kind === 'cheque' ? '/?reminder=cheques' : '/', self.location.origin);
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin !== url.origin) continue;
      try {
        await client.focus();
        await client.navigate(url.href);
        return;
      } catch { /* Open a new window if the existing window is unavailable. */ }
    }
    await self.clients.openWindow(url.href);
  })());
});
