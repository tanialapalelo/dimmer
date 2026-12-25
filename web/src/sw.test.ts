import source from '../public/sw.js?raw'

type Handler = (event: unknown) => void

/** Runs the real service worker file against a fake phone. */
function phone(fetchReply: () => Promise<Response>) {
  const handlers: Record<string, Handler> = {}
  const shown: { title: string; options: { body: string; tag: string; data: { id: string }; actions: { action: string; title: string }[] } }[] = []
  const opened: string[] = []
  const requests: { url: string; body: unknown }[] = []
  const self = {
    addEventListener: (type: string, h: Handler) => { handlers[type] = h },
    skipWaiting: () => {},
    registration: { showNotification: async (title: string, options: never) => { shown.push({ title, options }) } },
    clients: { claim: async () => {}, matchAll: async () => [], openWindow: async (url: string) => { opened.push(url) } },
  }
  const fetch = async (url: string, init: { body: string }) => {
    requests.push({ url, body: JSON.parse(init.body) })
    return fetchReply()
  }
  new Function('self', 'fetch', source)(self, fetch)
  const fire = async (type: string, event: object) => {
    const waits: Promise<unknown>[] = []
    handlers[type]!({ ...event, waitUntil: (p: Promise<unknown>) => waits.push(p) })
    await Promise.all(waits)
  }
  return {
    shown, opened, requests,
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
    expect(p.shown[0]!.options).toMatchObject({ body: 'Get the job', tag: 'dimmer', data: { id: 'r1' } })
    expect(p.shown[0]!.options.actions).toEqual([{ action: 'done', title: 'Done' }, { action: 'low', title: 'Low energy' }])
  })

  it('saves Done without opening the app', async () => {
    const p = phone(reply({ next: null }))
    await p.tap('done')
    expect(p.requests).toEqual([{ url: '/api/reminders/r1/answer', body: { answer: 'done' } }])
    expect(p.shown).toEqual([])
    expect(p.opened).toEqual([])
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
    expect(p.shown[0]!.options.body).toBe('Open Dimmer to try again.')
  })

  it('opens the app on a tap outside the buttons', async () => {
    const p = phone(reply({}))
    await p.tap('')
    expect(p.opened).toEqual(['/'])
    expect(p.requests).toEqual([])
  })
})
