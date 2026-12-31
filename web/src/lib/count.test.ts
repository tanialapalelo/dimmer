import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sent = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() => Promise.resolve(new Response()))
const payloads = () => sent.mock.calls.map(([, init]) => JSON.parse(init.body as string).payload)

async function load(id: string, asks: object = {}) {
  vi.resetModules()
  document.head.innerHTML = `<meta name="count" content="${id}">`
  vi.stubGlobal('fetch', sent)
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal('navigator', { language: 'id-ID', doNotTrack: null, ...asks })
  vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://example.com/search?q=secret')
  const counter = await import('./count')
  counter.startCounting()
  return counter
}

beforeEach(() => sent.mockClear())
afterEach(() => { document.head.innerHTML = '' })

describe('counting visits', () => {
  it('goes to our own address, without cookies or the page someone came from', async () => {
    const { visit, count } = await load('an-id')
    visit('/today'); visit('/today'); visit('/goals')
    count('goal-added', { kind: 'habit' })
    expect(payloads().map((p) => [p.url, p.name])).toEqual([['/', 'app-opened'], ['/today', undefined], ['/goals', undefined], ['/goals', 'goal-added']])
    expect(payloads()[3]).toEqual({ website: 'an-id', hostname: 'localhost', language: 'id-ID', screen: expect.stringMatching(/^\d+x\d+$/), title: '', url: '/goals', referrer: 'https://example.com', name: 'goal-added', data: { kind: 'habit' } })
    for (const [url, init] of sent.mock.calls) expect([url, init.credentials]).toEqual(['/count', 'omit'])
  })

  it('is silent without an id, and when the browser asks for it', async () => {
    for (const [id, asks] of [['', {}], ['an-id', { doNotTrack: '1' }], ['an-id', { globalPrivacyControl: true }]] as const) {
      const { visit } = await load(id, asks)
      visit('/today')
    }
    expect(sent).not.toHaveBeenCalled()
  })

  it('names a screen without the goal it is about', async () => {
    const { screenOf } = await load('')
    expect([screenOf({ tab: 'Today', focus: 'goal-1' }), screenOf({ tab: 'Goals', form: 'goal-1' }), screenOf({ tab: 'Goals', open: 'goal-1' }), screenOf({ tab: 'Board', open: 'photo-1' }), screenOf({ tab: 'Goals', progress: true })])
      .toEqual(['/timer', '/goal-form', '/goals', '/board', '/progress'])
  })
})
