import source from '../public/sw.js?raw'

type Handler = (event: unknown) => void

/** Runs the real service worker file against a fake phone. */
function phone(fetchReply: () => Promise<Response>, windows: object[] = []) {
  const handlers: Record<string, Handler> = {}
  const shown: { title: string; options: { body: string; tag: string; renotify: boolean; data: { id: string }; actions: { action: string; title: string }[] } }[] = []
  const opened: string[] = []
  const requests: { url: string; body: unknown; signal?: AbortSignal }[] = []
  const self = {
    addEventListener: (type: string, h: Handler) => { handlers[type] = h },
    skipWaiting: () => {},
    registration: { showNotification: async (title: string, options: never) => { shown.push({ title, options }) } },
    clients: { claim: async () => {}, matchAll: async () => windows, openWindow: async (url: string) => { opened.push(url) } },
  }
  const fetch = async (url: string, init: { body: string; signal?: AbortSignal }) => {
    requests.push({ url, body: JSON.parse(init.body), signal: init.signal })
    return fetchReply()
  }
  new Function('self', 'fetch', source)(self, fetch)
  const fire = async (type: string, event: object) => {
    const waits: Promise<unknown>[] = []
    handlers[type]!({ ...event, waitUntil: (p: Promise<unknown>) => waits.push(p) })
    await Promise.all(waits)
  }
  return {
    shown, opened, requests, fire,
    push: (message: object) => fire('push', { data: { json: () => message } }),
    tap: (action: string, id = 'r1') => fire('notificationclick', { action, notification: { data: { id }, close: () => {} } }),
  }
}

const reply = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status })

describe('service worker', () => {
  it('shows the step with its buttons', async () => {
    const p = phone(reply({ next: null }))
    await p.push({ reminderId: 'r1', title: 'Solve one', body: 'Get the job', actions: ['done', 'low'] })
    expect(p.shown[0]!.title).toBe('Solve one')
    expect(p.shown[0]!.options).toMatchObject({ body: 'Get the job', tag: 'dimmer', data: { id: 'r1' }, badge: '/badge-96.png' })
    expect(p.shown[0]!.options.actions).toEqual([{ action: 'done', title: 'Done' }, { action: 'low', title: 'Low energy' }])
  })

  it('saves Done without opening the app', async () => {
    const p = phone(reply({ next: null }))
    await p.tap('done')
    expect(p.requests[0]).toMatchObject({ url: '/api/reminders/r1/answer', body: { answer: 'done', timezone: expect.any(String) } })
    expect(p.shown).toEqual([])
    expect(p.opened).toEqual([])
  })

  it('goes on with the next goal after Done', async () => {
    const p = phone(reply({ next: { reminderId: 'r2', title: 'Read ten pages', body: 'Read more', actions: ['done', 'low'] } }))
    await p.tap('done')
    expect(p.shown[0]!.title).toBe('Read ten pages')
    expect(p.shown[0]!.options).toMatchObject({ data: { id: 'r2' }, renotify: false })
  })

  it('replaces the step with the low one', async () => {
    const p = phone(reply({ next: { reminderId: 'r1', title: 'Reread one', body: 'Get the job', actions: ['done'] } }))
    await p.tap('low')
    expect(p.shown[0]!.title).toBe('Reread one')
    expect(p.shown[0]!.options.actions).toEqual([{ action: 'done', title: 'Done' }])
  })

  it.each([
    ['offline', async () => { throw new TypeError('offline') }],
    ['refused', reply({}, 500)],
  ])('says so when a tap could not be saved: %s', async (_name, fetchReply) => {
    const p = phone(fetchReply as () => Promise<Response>)
    await p.tap('done')
    expect(p.shown[0]!.title).toBe("Couldn't save that")
    // The retry stays on the notification: the server still knows which day it was for.
    expect(p.shown[0]!.options.body).toBe('Check your connection, then tap again.')
    expect(p.shown[0]!.options.data).toEqual({ id: 'r1' })
    expect(p.shown[0]!.options.actions).toEqual([{ action: 'done', title: 'Done' }])
  })

  it('speaks the language of the message, also when a tap fails', async () => {
    const p = phone(reply({}, 500))
    await p.push({ reminderId: 'r1', title: 'Baca', body: 'Buku', actions: ['done', 'low'], language: 'id' })
    expect(p.shown[0]!.options.actions.map((a) => a.title)).toEqual(['Selesai', 'Energi rendah'])
    await p.fire('notificationclick', { action: 'done', notification: { data: p.shown[0]!.options.data, close: () => {} } })
    expect(p.shown[1]!.title).toBe('Gagal menyimpan')
    expect(p.shown[1]!.options.actions[0]!.title).toBe('Selesai')
  })

  it('opens the look back from the weekly message', async () => {
    const p = phone(reply({}))
    await p.push({ reminderId: 'r1', title: 'Your week: 4 steps', body: '', actions: [], open: 'review' })
    await p.fire('notificationclick', { action: '', notification: { data: p.shown[0]!.options.data, close: () => {} } })
    expect(p.opened).toEqual(['/#review'])
  })

  it('takes the privacy page to the app', async () => {
    const went: string[] = []
    const page = { url: 'https://dimmer.example/privacy', navigate: async (url: string) => { went.push(url); return page }, focus: async () => {} }
    const p = phone(reply({}), [page])
    await p.tap('')
    expect(went).toEqual(['/#today'])
  })

  it('opens the app on a tap outside the buttons', async () => {
    const p = phone(reply({}))
    await p.tap('')
    expect(p.opened).toEqual(['/#today'])
    expect(p.requests).toEqual([])
  })

  it('gives up on a connection that hangs', async () => {
    const p = phone(reply({ next: null }))
    await p.tap('done')
    expect(p.requests[0]!.signal).toBeInstanceOf(AbortSignal)
  })

  it('does not offer a retry when the goal is gone', async () => {
    const p = phone(reply({}, 404))
    await p.tap('done')
    expect(p.shown[0]!.options.body).toBe('Open Dimmer to see your board.')
    expect(p.shown[0]!.options.actions).toEqual([])
  })

  it("alerts for a new day's step, but not for the swap after a tap", async () => {
    const p = phone(reply({ next: { reminderId: 'r1', title: 'Low', body: '', actions: ['done'] } }))
    await p.push({ reminderId: 'r1', title: 'Solve one', body: '', actions: ['done', 'low'] })
    await p.tap('low')
    expect(p.shown.map((n) => n.options.renotify)).toEqual([true, false])
  })

  it('keeps a test apart from the real reminder', async () => {
    const p = phone(reply({}))
    await p.push({ reminderId: 'test', title: 'Test', body: '', actions: ['done'] })
    expect(p.shown[0]!.options.tag).not.toBe('dimmer')
  })
})

/** The service worker with a real-looking site and cache behind it. */
function browser(site: Record<string, string>) {
  const handlers: Record<string, Handler> = {}
  const store = new Map<string, Response>()
  const path = (r: string | { url: string }) => new URL(typeof r === 'string' ? r : r.url, 'https://dimmer.test').pathname
  const net = { up: true, status: 200, requests: [] as string[], signals: [] as (AbortSignal | undefined)[] }
  const fetch = async (r: string | { url: string }, init?: { signal?: AbortSignal }) => {
    net.requests.push(path(r))
    net.signals.push(init?.signal)
    if (!net.up) throw new TypeError('offline')
    const body = site[path(r)]
    const type = path(r).startsWith('/assets/') ? 'text/javascript' : 'text/html'
    return new Response(body ?? 'missing', { status: body === undefined ? 404 : net.status, headers: { 'Content-Type': type } })
  }
  const cache = {
    match: async (r: string | { url: string }) => store.get(path(r))?.clone(),
    put: async (r: string | { url: string }, response: Response) => { store.set(path(r), response) },
    addAll: async (urls: string[]) => {
      const all = await Promise.all(urls.map((u) => fetch(u)))
      if (all.some((x) => !x.ok)) throw new TypeError('bad response')
      urls.forEach((u, n) => store.set(u, all[n]!))
    },
    keys: async () => [...store.keys()].map((k) => ({ url: `https://dimmer.test${k}` })),
    delete: async (r: string | { url: string }) => store.delete(path(r)),
  }
  const self = {
    addEventListener: (type: string, h: Handler) => { handlers[type] = h },
    skipWaiting: () => {}, clients: { claim: async () => {} }, location: { origin: 'https://dimmer.test' },
  }
  new Function('self', 'fetch', 'caches', source)(self, fetch, { open: async () => cache })
  const fire = async (type: string, event: object) => {
    const waits: Promise<unknown>[] = []
    let answer: Promise<Response> | undefined
    handlers[type]!({ ...event, waitUntil: (p: Promise<unknown>) => waits.push(p), respondWith: (p: Promise<Response>) => { answer = p } })
    const response = await answer
    await Promise.all(waits)
    return response
  }
  return {
    net, store,
    install: () => fire('install', {}),
    get: (url: string, mode = 'cors', method = 'GET') => fire('fetch', { request: { url: `https://dimmer.test${url}`, mode, method } }),
  }
}

const page = (asset: string) => `<div id="root"></div><script src="/assets/${asset}"></script>`

describe('opening without a connection', () => {
  it('opens the app that was there last time', async () => {
    const b = browser({ '/': page('a.js'), '/assets/a.js': 'app a' })
    await b.install()
    b.net.up = false
    expect(await (await b.get('/', 'navigate'))!.text()).toContain('a.js')
    expect(await (await b.get('/assets/a.js'))!.text()).toBe('app a')
  })

  it('always prefers the newest app, and drops the old one', async () => {
    const site: Record<string, string> = { '/': page('a.js'), '/assets/a.js': 'app a' }
    const b = browser(site)
    await b.install()
    Object.assign(site, { '/': page('b.js'), '/assets/b.js': 'app b' })
    b.store.set('/assets/serif.woff2', new Response('font'))
    expect(await (await b.get('/', 'navigate'))!.text()).toContain('b.js')
    expect([...b.store.keys()].sort()).toEqual(['/', '/assets/b.js', '/assets/serif.woff2']) // the page doesn't name its fonts
  })

  it('keeps the old app when the new one arrives only half', async () => {
    const site: Record<string, string> = { '/': page('a.js'), '/assets/a.js': 'app a' }
    const b = browser(site)
    await b.install()
    site['/'] = page('b.js') // its script is missing
    await b.get('/', 'navigate')
    b.net.up = false
    expect(await (await b.get('/', 'navigate'))!.text()).toContain('a.js')
  })

  it('opens the saved app while the server is failing', async () => {
    const b = browser({ '/': page('a.js'), '/assets/a.js': 'app a' })
    await b.install()
    b.net.status = 502
    expect(await (await b.get('/', 'navigate'))!.text()).toContain('a.js')
  })

  it('never keeps a page that is not the app', async () => {
    const b = browser({ '/': page('a.js'), '/assets/a.js': 'app a', '/other': 'please log in' })
    await b.install()
    await b.get('/other', 'navigate')
    b.net.up = false
    expect(await (await b.get('/', 'navigate'))!.text()).toContain('a.js')
  })

  it('waits as long as it takes when there is nothing saved', async () => {
    const b = browser({ '/': page('a.js'), '/assets/a.js': 'app a' })
    await b.get('/', 'navigate')
    expect(b.net.signals[0]).toBeUndefined()
    await b.get('/', 'navigate')
    expect(b.net.signals.at(-1)).toBeInstanceOf(AbortSignal)
  })

  it('still gets new versions in browsers without AbortSignal.timeout', async () => {
    const site: Record<string, string> = { '/': page('a.js'), '/assets/a.js': 'app a' }
    const b = browser(site)
    await b.install()
    Object.assign(site, { '/': page('b.js'), '/assets/b.js': 'app b' })
    const original = AbortSignal.timeout
    Object.assign(AbortSignal, { timeout: undefined })
    try {
      expect(await (await b.get('/', 'navigate'))!.text()).toContain('b.js')
    } finally {
      Object.assign(AbortSignal, { timeout: original })
    }
  })

  it('saves one version at a time', async () => {
    const site: Record<string, string> = { '/': page('a.js'), '/assets/a.js': 'app a' }
    const b = browser(site)
    const first = b.get('/', 'navigate')
    Object.assign(site, { '/': page('b.js'), '/assets/b.js': 'app b' })
    await Promise.all([first, b.get('/', 'navigate')])
    const saved = await b.store.get('/')!.clone().text()
    expect([...b.store.keys()]).toContain(saved.includes('a.js') ? '/assets/a.js' : '/assets/b.js')
  })

  it('leaves the API and other sites alone', async () => {
    const b = browser({ '/': page('a.js'), '/assets/a.js': 'app a' })
    expect(await b.get('/api/goals')).toBeUndefined()
    expect(await b.get('/api/goals', 'navigate')).toBeUndefined()
    expect(await b.get('/', 'navigate', 'POST')).toBeUndefined()
  })
})
