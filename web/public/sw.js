// Dimmer's service worker shows the daily step and saves the answer without
// opening the app. It caches nothing, so the board is never out of date.
const LABELS = { done: 'Done', low: 'Low energy' }

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

// One tag for everything, so a new message replaces the old one.
function show(message) {
  return self.registration.showNotification(message.title, {
    body: message.body,
    tag: 'dimmer',
    icon: '/icon-192.png',
    data: { id: message.reminderId },
    actions: message.actions.map((action) => ({ action, title: LABELS[action] })),
  })
}

async function openApp() {
  const windows = await self.clients.matchAll({ type: 'window' })
  if (windows[0]) return windows[0].focus()
  return self.clients.openWindow('/')
}

async function answer(id, choice) {
  try {
    const response = await fetch(`/api/reminders/${encodeURIComponent(id)}/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answer: choice }),
    })
    if (!response.ok) throw new Error(`answered ${response.status}`)
    const { next } = await response.json()
    if (next) await show(next)
    for (const window of await self.clients.matchAll({ type: 'window' })) window.postMessage('changed')
  } catch {
    // A tap must never vanish silently, for example without a connection.
    await show({ reminderId: id, title: "Couldn't save that", body: 'Open Dimmer to try again.', actions: [] })
  }
}

self.addEventListener('push', (event) => event.waitUntil(show(event.data.json())))

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const { action } = event
  event.waitUntil(action ? answer(event.notification.data.id, action) : openApp())
})
