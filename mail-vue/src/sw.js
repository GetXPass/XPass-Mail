self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

self.addEventListener('push', event => {
  let data = {}
  try { data = event.data?.json() || {} } catch { data = {body: event.data?.text() || 'New mail in XPass HQ'} }
  event.waitUntil(self.registration.showNotification(data.title || 'New mail in XPass HQ', {
    body: data.body || 'A new message has arrived.',
    icon: '/android-chrome-192x192.png',
    badge: '/android-chrome-192x192.png',
    tag: data.tag || 'xpass-mail',
    data: {url: data.url || '/email'},
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const target = new URL(event.notification.data?.url || '/email', self.location.origin).href
  event.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(clients => {
    const existing = clients.find(client => new URL(client.url).origin === self.location.origin)
    if (existing) {
      existing.navigate(target)
      return existing.focus()
    }
    return self.clients.openWindow(target)
  }))
})
