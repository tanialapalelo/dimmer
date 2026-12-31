// Dimmer's service worker shows the daily step, saves the answer without
// opening the app, and lets the app open without a connection. It keeps only
// the app itself; the page remembers the board (src/lib/saved.ts).
const CACHE = 'app'
const WORDS = {
  en: { done: 'Done', low: 'Low energy', later: 'Not today', failed: "Couldn't save that", again: 'Check your connection, then tap again.', open: 'Open Dimmer to see your board.' },
  id: { done: 'Selesai', low: 'Energi rendah', later: 'Lain hari', failed: 'Gagal menyimpan', again: 'Cek koneksimu, lalu ketuk lagi.', open: 'Buka Dimmer untuk melihat papanmu.' },
}
const wordsOf = (language) => WORDS[language] ?? WORDS.en

self.addEventListener('install', (event) => {
  self.skipWaiting()
  // Without this copy Dimmer still works online, so a failure is no problem.
  event.waitUntil(fetch('/').then(keep).catch(() => {}))
})
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

// Keeps the page together with the scripts and styles it names, so a saved page
// never misses one. Vite names those files after their content.
async function keepApp(response) {
  if (!response.ok) return
  const html = await response.clone().text()
  if (!html.includes('id="root"')) return // not our page
  const cache = await caches.open(CACHE)
  const saved = await cache.match('/')
  if (saved && (await saved.text()) === html) return
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1])
  await cache.addAll(assets)
  await cache.put('/', response)
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url)
    // Fonts and photos stay: the page doesn't name them, and the new version most likely uses the same ones.
    if (pathname !== '/' && !assets.includes(pathname) && !/\.(woff2|webp)$/.test(pathname)) await cache.delete(request)
  }
}

// One at a time, so two versions never mix.
let keeping = Promise.resolve()
function keep(response) {
  keeping = keeping.then(() => keepApp(response)).catch(() => {})
  return keeping
}

// The newest page when the network answers in time, otherwise the saved one.
async function openPage(event) {
  const saved = await (await caches.open(CACHE)).match('/')
  let response
  try {
    // Without a saved page, a slow answer is still better than none.
    response = await fetch(event.request, saved ? { signal: AbortSignal.timeout?.(5000) } : undefined)
    if (response.status < 500 && response.status !== 429) {
      // Other addresses have a title of their own, and the app opens on this one.
      if (new URL(event.request.url).pathname === '/') event.waitUntil(keep(response.clone()))
      return response
    }
  } catch {
    // No connection, or one too slow to wait for.
  }
  return saved ?? response ?? Response.error()
}

async function openAsset(request) {
  const cache = await caches.open(CACHE)
  const saved = await cache.match(request)
  if (saved) return saved
  const response = await fetch(request)
  if (response.ok) await cache.put(request, response.clone()) // fonts and photos, which the page doesn't name
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const { origin, pathname } = new URL(request.url)
  if (request.method !== 'GET' || origin !== self.location.origin || pathname.startsWith('/api/')) return
  if (request.mode === 'navigate') event.respondWith(openPage(event))
  else if (pathname.startsWith('/assets/')) event.respondWith(openAsset(request))
})

// One tag for every reminder, so a new one replaces the old one. The phone
// stays quiet on a replacement unless renotify is set.
function show(message, renotify = false) {
  return self.registration.showNotification(message.title, {
    body: message.body,
    tag: message.reminderId === 'test' ? 'dimmer-test' : 'dimmer',
    renotify,
    icon: '/icon-192.png',
    badge: '/badge-96.png', // Android draws only its shape, in the status bar
    data: { id: message.reminderId, language: message.language, open: message.open },
    actions: message.actions.map((action) => ({ action, title: wordsOf(message.language)[action] })),
  })
}

// Opens today, or the look back after the weekly message.
async function openApp(where = 'today') {
  const windows = await self.clients.matchAll({ type: 'window' })
  if (!windows[0]) return self.clients.openWindow(`/#${where}`)
  // The privacy page and a restore link don't listen, so they make way.
  if (new URL(windows[0].url).pathname !== '/') return (await windows[0].navigate(`/#${where}`))?.focus()
  windows[0].postMessage(where)
  return windows[0].focus()
}

// A tap must never vanish silently, for example without a connection. Trying
// again happens here and not in the app, because this reminder knows its day.
function showFailure({ id, language }, choice, canRetry) {
  const words = wordsOf(language)
  return show({
    reminderId: id,
    language,
    title: words.failed,
    body: canRetry ? words.again : words.open,
    actions: canRetry ? [choice] : [],
  })
}

async function answer(data, choice) {
  let next
  try {
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions()
    const response = await fetch(`/api/reminders/${encodeURIComponent(data.id)}/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answer: choice, timezone: timeZone }),
      // The browser stops a service worker that waits too long, and then
      // nobody would hear that the tap was lost.
      signal: AbortSignal.timeout?.(15000),
    })
    // Signed out, or the goal is gone: trying again can't help.
    if (response.status === 401 || response.status === 404) return showFailure(data, choice, false)
    if (!response.ok) throw new Error(`answered ${response.status}`)
    next = (await response.json()).next
  } catch {
    return showFailure(data, choice, true)
  }
  if (next) await show(next)
  for (const window of await self.clients.matchAll({ type: 'window' })) window.postMessage('changed')
}

self.addEventListener('push', (event) => event.waitUntil(show(event.data.json(), true)))

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const { action } = event
  event.waitUntil(action ? answer(event.notification.data, action) : openApp(event.notification.data?.open))
})
