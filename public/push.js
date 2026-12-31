// The part of the service worker (vite.config.ts) that shows notifications and opens what they are about.
// What comes in them is written in convex/push.ts.

self.addEventListener('push', (event) => {
  const { title = 'Kinora', body, language, path = '/' } = event.data ? event.data.json() : {}
  event.waitUntil(
    self.registration.showNotification(title, { body, lang: language, icon: '/icon-192.png', badge: '/badge.png', data: { path } }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(open(event.notification.data.path))
})

/** In the app when it is open already, which then goes there by itself (src/lib/notifications.ts). */
async function open(path) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const shown = windows.find(({ focused }) => focused) ?? windows[0]
  if (!shown) return await self.clients.openWindow(path)
  await shown.focus()
  shown.postMessage({ kind: 'open', path })
}
