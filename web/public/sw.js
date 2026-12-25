// Dimmer's service worker shows the daily step and saves the answer without
// opening the app. It caches nothing, so the board is never out of date.
const LABELS = { done: 'Done', low: 'Low energy' }

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

// One tag for every reminder, so a new one replaces the old one. The phone
// stays quiet on a replacement unless renotify is set.
function show(message, renotify = false) {
  return self.registration.showNotification(message.title, {
    body: message.body,
    tag: message.reminderId === 'test' ? 'dimmer-test' : 'dimmer',
    renotify,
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

// A tap must never vanish silently, for example without a connection. Trying
// again happens here and not in the app, because this reminder knows its day.
function showFailure(id, choice, canRetry) {
  return show({
    reminderId: id,
    title: "Couldn't save that",
    body: canRetry ? 'Check your connection, then tap again.' : 'Open Dimmer to see your board.',
    actions: canRetry ? [choice] : [],
  })
}

async function answer(id, choice) {
  let next
  try {
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions()
    const response = await fetch(`/api/reminders/${encodeURIComponent(id)}/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answer: choice, timezone: timeZone }),
      // The browser stops a service worker that waits too long, and then
      // nobody would hear that the tap was lost.
      signal: AbortSignal.timeout(15000),
    })
    // Signed out, or the goal is gone: trying again can't help.
    if (response.status === 401 || response.status === 404) return showFailure(id, choice, false)
    if (!response.ok) throw new Error(`answered ${response.status}`)
    next = (await response.json()).next
  } catch {
    return showFailure(id, choice, true)
  }
  if (next) await show(next)
  for (const window of await self.clients.matchAll({ type: 'window' })) window.postMessage('changed')
}

self.addEventListener('push', (event) => event.waitUntil(show(event.data.json(), true)))

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const { action } = event
  event.waitUntil(action ? answer(event.notification.data.id, action) : openApp())
})
