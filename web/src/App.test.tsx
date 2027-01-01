import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { App } from './App'
import type { Arranged, SavedPin } from './lib/api'
import { wordsId } from './lib/pins'
import { renameInLook } from './lib/saved'
import * as install from './lib/install'
import * as photo from './lib/photo'
import * as push from './lib/push'
import * as poster from './lib/poster'
import { setLanguage } from './lib/words'
import { dateOf } from './lib/month'
import { setCurrency } from './lib/currency'
import { fakeServer, goal, piece, type Call } from './test/server'

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
const me = { body: { timezone: zone, pushKey: 'key', remindAt: '19:30', boardLines: ['Small steps count.'], ai: false, language: 'en' } }
const user = userEvent.setup()
const PASTE = 'Already have a board? Paste its restore link'

beforeEach(() => {
  window.history.replaceState(null, '', '/#today')
  localStorage.clear()
  setLanguage('en')
  vi.spyOn(install, 'useInstall').mockReturnValue('installed')
  vi.spyOn(push, 'reminderState').mockResolvedValue('on')
  vi.spyOn(push, 'refreshReminders').mockResolvedValue()
  vi.spyOn(photo, 'shrinkPhoto').mockResolvedValue(new Blob(['jpeg'], { type: 'image/jpeg' }))
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }))
})

const energy = (name: 'Low' | 'Medium' | 'High') => screen.getByRole('button', { name })
const back = async () => { window.history.back(); await new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true })) }
const tick = (title: string) => screen.getByRole('checkbox', { name: new RegExp(`, ${title}$`) })

/** Past the ideas, to the form for a first goal. */
async function ownGoal() {
  await user.click(await screen.findByRole('button', { name: 'Write my own goal' }))
  return screen.getByLabelText('What do you want?')
}
/** From the ideas to the plan, without answering a question. */
async function choose(...titles: string[]) {
  for (const title of titles) await user.click(await screen.findByRole('button', { name: title }))
  await user.click(screen.getByRole('button', { name: /^Go on with/ }))
  await user.click(await screen.findByRole('button', { name: titles.length > 1 ? 'Skip all questions' : 'Skip' }))
  await screen.findByRole('heading', { name: 'This is your plan' })
}
const begin = () => user.click(screen.getByRole('button', { name: 'Start with this plan' }))
async function fillGoal() {
  await user.type(await ownGoal(), 'Run a race')
}

describe('joining', () => {
  const newcomer = () => {
    let joined = false
    let list: unknown[] = []
    return fakeServer({
      'GET /api/me': () => (joined ? me : { status: 401, body: { message: 'x' } }),
      'GET /api/goals': () => ({ body: list }),
      'POST /api/join': () => { joined = true; return { body: { restore: 'x' } } },
      'POST /api/goals': () => { list = [goal('money', 'Save money')]; return { status: 201, body: list[0] } },
      'PUT /api/goals/money/pieces': {},
    })
  }

  it('starts a board with one tap, and offers the reminder and the link once it has a goal', async () => {
    vi.mocked(push.reminderState).mockResolvedValue('off')
    const enable = vi.spyOn(push, 'enableReminders').mockResolvedValue('on')
    const calls = newcomer()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Start my board' }))
    expect(await screen.findByRole('heading', { name: /What do you want in 20/ })).toBeVisible()
    expect(calls.find((c) => c.route === 'POST /api/join')!.body).toEqual({ timezone: zone, language: 'en' })
    expect(screen.queryByLabelText('Your restore link')).toBeNull() // nothing to lose yet
    await choose('Emergency fund')
    await begin()
    expect(await screen.findByLabelText('Your restore link')).toHaveValue(`${window.location.origin}/restore#x`)
    await user.click(await screen.findByRole('button', { name: 'Turn on reminders' }))
    expect(enable).toHaveBeenCalledWith('key')
    expect(await screen.findByText('Reminders are on for this phone.')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'I saved it, go on' }))
    expect(await screen.findByRole('region', { name: 'Vision board' })).toBeVisible()
  })

  it('asks again for the link when the app was closed before it was saved', async () => {
    newcomer()
    const routes = globalThis.fetch
    let fails = true
    vi.stubGlobal('fetch', (path: string, init: RequestInit = {}) => {
      if (path !== '/api/restore-link') return routes(path, init)
      return Promise.resolve(new Response(fails ? '{}' : '{"restore":"second"}', { status: fails ? 500 : 200, headers: { 'Content-Type': 'application/json' } }))
    })
    const first = render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Start my board' }))
    await screen.findByRole('heading', { name: /What do you want in 20/ })
    first.unmount()
    sessionStorage.clear() // the phone closed the app
    const next = render(<App />)
    await choose('Emergency fund')
    await begin()
    await user.click(await screen.findByRole('button', { name: 'Make my link' }))
    expect(await screen.findByRole('alert')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Not now' })) // nobody gets stuck here
    expect(await screen.findByRole('region', { name: 'Vision board' })).toBeVisible()
    next.unmount()

    fails = false
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Make my link' }))
    expect(await screen.findByLabelText('Your restore link')).toHaveValue(`${window.location.origin}/restore#second`)
    await user.click(screen.getByRole('button', { name: 'I saved it, go on' }))
    expect(localStorage.getItem('dimmer-link-unsaved')).toBeNull()
  })

  it('never offers a link that Settings already replaced', async () => {
    newcomer()
    const routes = globalThis.fetch
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => (url === '/api/restore-link' ? Promise.resolve(new Response('{"restore":"newer"}', { headers: { 'Content-Type': 'application/json' } })) : routes(url, init)))
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Start my board' }))
    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    await user.click(screen.getByRole('button', { name: 'Make a restore link' }))
    expect(await screen.findByLabelText('Your restore link')).toHaveValue(`${window.location.origin}/restore#newer`)
    await user.click(screen.getByRole('button', { name: 'Back' }))
    await choose('Emergency fund')
    await begin()
    expect(await screen.findByRole('region', { name: 'Vision board' })).toBeVisible()
  })

  it('says why no board could be made, and what is no restore link', async () => {
    const calls = fakeServer({ 'GET /api/me': { status: 401, body: {} }, 'POST /api/join': { status: 403, body: { message: 'Dimmer has no room for more people right now.' } } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Start my board' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('no room for more people')
    await user.type(screen.getByLabelText(PASTE), 'hello')
    await user.click(screen.getByRole('button', { name: 'Open my board' }))
    expect(screen.getByRole('alert')).toHaveTextContent('That is not a restore link.')
    expect(calls.some((c) => c.route === 'POST /api/restore')).toBe(false)
  })

  it('offers to try again when the server cannot be reached', async () => {
    fakeServer({})
    render(<App />)
    expect(await screen.findByRole('alert')).toHaveTextContent("Dimmer can't be reached")
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible()
  })

  it('follows the phone to a new time zone', async () => {
    const calls = fakeServer({ 'GET /api/me': { body: { timezone: 'Pacific/Apia', pushKey: 'key', remindAt: '19:30', boardLines: ['Small steps count.'], ai: false, language: 'en' } }, 'PUT /api/timezone': {}, 'GET /api/goals': { body: [goal('a', 'Job')] } })
    render(<App />)
    await screen.findByText('Job medium')
    expect(calls).toContainEqual({ route: 'PUT /api/timezone', body: { timezone: zone } })
  })

  it('opens a restore link and removes the secret from the address', async () => {
    window.history.replaceState(null, '', '/restore#secret-token')
    const calls = fakeServer({ 'POST /api/restore': {}, 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Job')] } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Open my board here' }))
    await screen.findByText('Job medium')
    expect(calls[0]).toEqual({ route: 'POST /api/restore', body: { restore: 'secret-token' } })
    expect(window.location.href).not.toContain('secret-token')
  })
})

describe('first goals', () => {
  it('makes the goals someone taps, and never twice after a failure', async () => {
    let list: unknown[] = []
    let working = false
    const calls = fakeServer({
      'GET /api/me': me, 'GET /api/goals': () => ({ body: list }),
      'POST /api/goals': (body) => ({ status: 201, body: goal((body as { topic: string }).topic, 'x') }),
      'PUT /api/goals/tidy/pieces': {}, 'PUT /api/goals/travel': { body: goal('travel', 'x') },
      'PUT /api/goals/travel/pieces': () => (working ? {} : { status: 500, body: { message: 'Something went wrong on our side. Try again.' } }),
    })
    render(<App />)
    await choose('Clear out my room', 'Take a dream trip')
    await begin()
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side')
    working = true
    list = [goal('tidy', 'Clear out my room'), goal('travel', 'Take a dream trip')]
    const trip = within(screen.getByRole('region', { name: 'Take a dream trip' }))
    await user.type(trip.getByRole('textbox', { name: 'Goal' }), ' to Japan') // changed after it was half saved
    await begin()
    expect(await screen.findByRole('region', { name: 'Vision board' })).toBeVisible()
    expect(calls.filter((c) => c.route === 'POST /api/goals').map((c) => c.body)).toMatchObject([{ kind: 'project', topic: 'tidy' }, { kind: 'project', topic: 'travel' }])
    expect(calls.findLast((c) => c.route === 'PUT /api/goals/travel')!.body).toMatchObject({ title: 'Take a dream trip to Japan' })
  })

  it('keeps the plan when the connection drops halfway', async () => {
    let list: unknown[] = []
    fakeServer({
      'GET /api/me': me, 'GET /api/goals': () => ({ body: list }), 'PUT /api/goals/tidy/pieces': {},
      'POST /api/goals': (body) => {
        const { topic, title } = body as { topic: string; title: string }
        if (topic !== 'tidy') return { status: 500, body: { message: 'Something went wrong on our side. Try again.' } }
        list = [goal(topic, title)]
        return { status: 201, body: list[0] }
      },
    })
    render(<App />)
    await choose('Clear out my room', 'Take a dream trip')
    await begin()
    await screen.findByRole('alert')
    fireEvent(document, new Event('visibilitychange')) // back from the wifi settings
    await new Promise((done) => setTimeout(done, 50))
    expect(screen.getByRole('button', { name: 'Start with this plan' })).toBeEnabled()
    expect(screen.getByRole('region', { name: 'Take a dream trip' })).toBeVisible()
  })

  it('asks two quick questions, and the plan follows the answers', async () => {
    let list: unknown[] = []
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': () => ({ body: list }), 'POST /api/goals': (body) => { list = [goal('a', (body as { title: string }).title)]; return { status: 201, body: list[0] } } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Exercise every week' }))
    await user.click(screen.getByRole('button', { name: 'Go on with 1 goal' }))
    await user.click(within(await screen.findByRole('group', { name: 'How many times a week?' })).getByRole('button', { name: '2' }))
    await user.click(screen.getByRole('button', { name: 'On weekdays' }))
    await user.click(screen.getByRole('button', { name: 'Show my plan' }))
    expect(await screen.findByRole('textbox', { name: 'Goal' })).toHaveValue('Exercise 2 times a week')
    await user.click(screen.getByRole('button', { name: 'Try another: What I do' }))
    expect(screen.getByRole('textbox', { name: 'What I do' })).toHaveValue('Follow a workout video')
    await user.clear(screen.getByRole('textbox', { name: 'What I do' }))
    await begin()
    expect(screen.getByRole('alert')).toHaveTextContent('Fill in what you do.')
    await user.type(screen.getByRole('textbox', { name: 'What I do' }), 'Swim')
    // Looking back at the questions keeps what was written.
    await back()
    await user.click(await screen.findByRole('button', { name: 'Show my plan' }))
    expect(await screen.findByRole('textbox', { name: 'What I do' })).toHaveValue('Swim')
    await begin()
    await screen.findByRole('region', { name: 'Vision board' })
    expect(calls.find((c) => c.route === 'POST /api/goals')!.body).toMatchObject({ stepMedium: 'Swim', perWeek: 2, days: [2, 4], kind: 'habit' })
  })

  it('finds a goal by a word, and hands the word to the form when there is none', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [] } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Faith and giving' }))
    expect(screen.getByRole('button', { name: 'Weekly worship' })).toBeVisible()
    await user.type(screen.getByRole('searchbox'), 'passport')
    expect(within(screen.getByRole('list', { name: 'Ideas' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Get a passport'])
    await user.clear(screen.getByRole('searchbox'))
    await user.type(screen.getByRole('searchbox'), 'Adopt a cat')
    await user.click(screen.getByRole('button', { name: 'Write my own goal' }))
    expect(screen.getByLabelText('What do you want?')).toHaveValue('Adopt a cat')
  })

  it('ticks reading by the day, and counts a book when it is finished', async () => {
    let value = 0
    const books = () => goal('a', 'Read 12 books', { kind: 'number', unit: 'books', start: 0, target: 12, value, added: value, doneToday: value > 0, stepLow: 'Read 2 pages', stepMedium: 'Read 10 pages', stepFull: 'Read a chapter', week: [{ date: dateOf(new Date()), done: false }] })
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': () => ({ body: [books()] }), 'POST /api/goals/a/amounts': () => { value++; return {} } })
    render(<App />)
    expect(await screen.findByRole('checkbox', { name: 'Read 10 pages, Read 12 books' })).toBeVisible()
    expect(screen.getByText('Read 12 books, 0 of 12 books')).toBeVisible()
    expect(screen.queryByPlaceholderText(/How m/)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'I finished a book: Read 12 books' }))
    expect(await screen.findByText('Read 12 books, 1 of 12 books')).toBeVisible()
    expect(calls.filter((c) => c.route.startsWith('POST')).map((c) => c.body)).toMatchObject([{ amount: 1 }])
  })

  it('returns to the goals after writing one, not to the list of ideas', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Job')] }, 'POST /api/goals': { status: 201, body: goal('b', 'Swim') } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Goals' }))
    await user.click(screen.getByRole('button', { name: 'Add a goal' }))
    await user.type(await ownGoal(), 'Swim every week')
    await user.click(screen.getByRole('button', { name: 'Save goal' }))
    expect(await screen.findByRole('button', { name: 'Add a goal' })).toBeVisible()
  })

  it('adds a goal from the list to a board that has some', async () => {
    let list = [goal('a', 'Job')]
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': () => ({ body: list }), 'POST /api/goals': (body) => { list = [...list, goal('b', (body as { title: string }).title)]; return { status: 201, body: list[1] } } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Goals' }))
    await user.click(screen.getByRole('button', { name: 'Add a goal' }))
    await choose('Read more books')
    await begin()
    expect(await screen.findByText('Read 12 books', { selector: 'b' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Add a goal' })).toBeVisible()
  })

  it('reaches Settings without a goal', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [] } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    expect(await screen.findByRole('button', { name: 'Delete my account' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('button', { name: 'Emergency fund' })).toBeVisible()
  })

  it('fills the form from an idea', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [] } })
    render(<App />)
    await ownGoal()
    await user.click(screen.getByRole('button', { name: 'Run 5 km' }))
    expect(screen.getByLabelText('What do you want?')).toHaveValue('Run 5 km')
    expect(screen.getByRole('button', { name: /^Finish it step by step/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Step 1')).not.toHaveValue('')
  })
})

describe('language', () => {
  it('changes every text at once and tells the server', async () => {
    let saved = 'en'
    const calls = fakeServer({ 'GET /api/me': () => ({ body: { ...me.body, language: saved } }), 'GET /api/goals': { body: [goal('a', 'Job')] }, 'PUT /api/language': (body) => { saved = (body as { language: string }).language; return {} } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    await user.click(screen.getByRole('button', { name: 'Bahasa Indonesia' }))
    expect(await screen.findByRole('heading', { name: 'Pengaturan' })).toBeVisible()
    expect(calls).toContainEqual({ route: 'PUT /api/language', body: { language: 'id' } })
    expect(document.documentElement.lang).toBe('id')
    await user.click(screen.getByRole('button', { name: 'Hari ini' }))
    expect(await screen.findByRole('list', { name: 'Yang dikerjakan hari ini' })).toBeVisible()
  })

  it('follows what was chosen on another phone', async () => {
    fakeServer({ 'GET /api/me': { body: { ...me.body, language: 'id' } }, 'GET /api/goals': { body: [goal('a', 'Job')] } })
    render(<App />)
    expect(await screen.findByRole('button', { name: 'Tujuan' })).toBeVisible()
  })
})

describe('sharing', () => {
  const drawn = (draw: { mock: { lastCall?: unknown[] } }) => (draw.mock.lastCall![0] as { id: string }[]).map((p) => p.id)
  const saved = (calls: Call[]) => calls.filter((c) => c.route === 'PUT /api/board').map((c) => (c.body as { pins: SavedPin[] }).pins.filter((p) => !p.off).map((p) => p.id))
  const arranged: Arranged = { pins: ['say-a', 'photo-a', 'way-a', 'say-b', 'way-b', wordsId('Small steps count.'), 'photo-b'].map((id) => ({ id, height: 1.5 })), photos: [] }
  async function sharing({ goals = [goal('a', 'Job'), goal('b', 'Secret')], board = arranged, lines = ['Small steps count.'], routes = {} } = {}) {
    const draw = vi.spyOn(poster, 'drawPoster').mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' }))
    const calls = fakeServer({ 'GET /api/me': { body: { ...me.body, boardLines: lines } }, 'GET /api/goals': { body: goals }, 'GET /api/board': { body: board }, 'PUT /api/board': {}, ...routes })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Board' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Arrange' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Share' }))
    expect(await screen.findByRole('img', { name: 'Your board as a picture' })).toBeVisible()
    return { draw, calls }
  }
  afterEach(() => localStorage.clear())

  it('has one arrangement: what moves here moves on the board, and the other way round', async () => {
    const { draw, calls } = await sharing()
    const order = arranged.pins!.map((p) => p.id)
    expect(drawn(draw)).toEqual(order)
    await user.click(screen.getByRole('button', { name: 'Job line' }))
    await user.click(screen.getByRole('button', { name: 'Secret line' }))
    const traded = order.map((id) => (id === 'say-a' ? 'say-b' : id === 'say-b' ? 'say-a' : id))
    expect(drawn(draw)).toEqual(traded)
    await waitFor(() => expect(saved(calls)).toEqual([traded]))

    await user.click(screen.getByRole('button', { name: 'Back' }))
    await user.click(await screen.findByRole('button', { name: 'Arrange' }))
    await user.click(screen.getByRole('button', { name: 'Job, progress' }))
    await user.click(screen.getByRole('button', { name: 'Take off' }))
    await user.click(screen.getByRole('button', { name: 'Done' }))
    await user.click(await screen.findByRole('button', { name: 'Share' }))
    await waitFor(() => expect(drawn(draw)).toEqual(traded.filter((id) => id !== 'way-a')))
    await user.click(screen.getByRole('button', { name: 'Put on the picture: Job, progress' }))
    expect(drawn(draw)[0]).toBe('way-a')
    await waitFor(() => expect(saved(calls).at(-1)![0]).toBe('way-a'))
  })

  it('hides a goal from every picture, but not from the board', async () => {
    const { draw, calls } = await sharing()
    await user.click(screen.getByRole('button', { name: 'Secret line' }))
    await user.click(screen.getByRole('button', { name: 'Hide all of this goal' }))
    const left = ['say-a', 'photo-a', 'way-a', wordsId('Small steps count.')]
    expect(drawn(draw)).toEqual(left)
    for (const name of ['Phone', 'More photos', 'Story', 'Post', 'Square', 'Laptop', 'Whole board']) {
      await user.click(screen.getByRole('button', { name }))
      expect(drawn(draw)).toEqual(left)
    }
    expect(screen.queryByRole('button', { name: /^Put on the picture: Secret/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Share picture' })).toBeNull() // this browser can't
    expect(saved(calls)).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('button', { name: 'Secret line' })).toBeVisible()

    cleanup() // it is remembered
    const again = await sharing()
    expect(drawn(again.draw)).toEqual(left)
    await user.click(screen.getByRole('button', { name: 'Show again: Secret' }))
    expect(drawn(again.draw)).toEqual(arranged.pins!.map((p) => p.id))
  })

  it('leaves out the steps and keeps the photos', async () => {
    const { draw, calls } = await sharing()
    const all = arranged.pins!.map((p) => p.id)
    await user.click(screen.getByRole('button', { name: 'Secret, progress' }))
    await user.click(screen.getByRole('button', { name: 'Hide' }))
    expect(drawn(draw)).toEqual(all.filter((id) => id !== 'way-b')) // only that one
    await user.click(screen.getByRole('button', { name: 'Show again: Secret, progress' }))
    expect(drawn(draw)).toEqual(all)

    await user.click(screen.getByRole('checkbox', { name: 'Show progress and next steps' }))
    expect(drawn(draw)).toEqual(all.filter((id) => !id.startsWith('way-')))
    expect(screen.queryByRole('button', { name: /^(Put on the picture|Show again): .*progress/ })).toBeNull()
    expect(saved(calls)).toEqual([]) // the board keeps them
  })

  it('keeps a sentence hidden when its words change', async () => {
    await sharing()
    await user.click(screen.getByRole('button', { name: 'Small steps count.' }))
    await user.click(screen.getByRole('button', { name: 'Hide' }))
    cleanup()
    renameInLook(wordsId('Small steps count.'), wordsId('Private.'))
    const { draw } = await sharing({ lines: ['Private.'] })
    expect(drawn(draw)).not.toContain(wordsId('Private.'))
    expect(screen.getByRole('button', { name: 'Show again: Private.' })).toBeVisible()
  })

  it('never saves a picture that is older than the last change', async () => {
    const { draw } = await sharing()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save picture' })).toBeEnabled())
    let finish: (blob: Blob) => void = () => {}
    draw.mockReturnValue(new Promise((done) => { finish = done }))
    await user.click(screen.getByRole('button', { name: 'Secret line' }))
    await user.click(screen.getByRole('button', { name: 'Hide all of this goal' }))
    expect(screen.getByRole('button', { name: 'Save picture' })).toBeDisabled()
    finish(new Blob(['y']))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save picture' })).toBeEnabled())
  })

  it('says when a move is not saved, and tries again', async () => {
    let working = false
    const { calls } = await sharing({ routes: { 'PUT /api/board': () => (working ? {} : { status: 500, body: { message: 'Something went wrong on our side. Try again.' } }) } })
    await user.click(screen.getByRole('button', { name: 'Job line' }))
    await user.click(screen.getByRole('button', { name: 'Taller' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side')
    working = true
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(saved(calls)).toHaveLength(2)
  })

  it('saves a move after leaving, once the server answers again', async () => {
    let working = false
    let kept = arranged
    const { calls } = await sharing({ routes: {
      'GET /api/board': () => ({ body: kept }),
      'PUT /api/board': (body: unknown) => { if (!working) return { status: 500, body: { message: 'Try again.' } }; kept = { ...kept, pins: (body as { pins: SavedPin[] }).pins }; return {} },
    } })
    await user.click(screen.getByRole('button', { name: 'Job line' }))
    await user.click(screen.getByRole('button', { name: 'Secret line' }))
    expect(await screen.findByRole('alert')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    await user.click(await screen.findByRole('button', { name: 'Arrange' }))
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeVisible() // it says so on the next screen too
    await user.click(screen.getByRole('button', { name: 'Back' }))
    working = true
    const loads = calls.filter((c) => c.route === 'GET /api/board').length
    fireEvent(window, new Event('online'))
    await waitFor(() => expect(calls.filter((c) => c.route === 'GET /api/board').length).toBeGreaterThan(loads))
    expect(kept.pins![0]!.id).toBe('say-b')
  })

  it('never puts an older move on top of a newer one from another screen', async () => {
    const answers: (() => void)[] = []
    const { calls } = await sharing({ routes: { 'PUT /api/board': () => new Promise((done) => answers.push(() => done({}))) } })
    const trade = async (a: string, b: string) => { await user.click(screen.getByRole('button', { name: a })); await user.click(screen.getByRole('button', { name: b })) }
    await trade('Job line', 'Secret line')
    await trade('Job line', 'Job, picture')
    await user.click(screen.getByRole('button', { name: 'Back' }))
    await user.click(await screen.findByRole('button', { name: 'Arrange' }))
    await trade('Secret line', 'Secret, picture')
    await waitFor(() => expect(answers).toHaveLength(1)) // the first one is still on its way
    answers[0]!()
    await waitFor(() => expect(answers).toHaveLength(2))
    answers[1]!()
    await user.click(screen.getByRole('button', { name: 'Done' }))
    await screen.findByRole('region', { name: 'Vision board' })
    expect(saved(calls)).toHaveLength(2)
    expect(saved(calls).at(-1)![0]).toBe('photo-b')
  })

  it('follows another phone while it is open', async () => {
    let body = arranged
    const { draw, calls } = await sharing({ routes: { 'GET /api/board': () => ({ body }) } })
    body = { ...arranged, pins: arranged.pins!.toReversed() }
    fireEvent(window, new Event('online'))
    await waitFor(() => expect(drawn(draw)[0]).toBe('photo-b'))
    await user.click(screen.getByRole('button', { name: 'Job line' }))
    await user.click(screen.getByRole('button', { name: 'Taller' }))
    await waitFor(() => expect(saved(calls)).toEqual([body.pins!.map((p) => p.id)]))
  })

  it('changes the shape, the size of the photos and the year', async () => {
    const { draw } = await sharing()
    expect(draw.mock.lastCall![1]).toEqual({ shape: 'board', columns: 4, year: true }) // as many as on this screen
    await user.click(screen.getByRole('button', { name: 'Laptop' }))
    await user.click(screen.getByRole('button', { name: 'Bigger photos' }))
    await user.click(screen.getByRole('checkbox', { name: 'Show the year' }))
    expect(draw.mock.lastCall![1]).toEqual({ shape: 'laptop', columns: 4, year: false })
  })
})

describe('goal form', () => {
  const kind = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })
  const weekday = (name: string) => screen.getByRole('button', { name })

  it('writes the steps and the sentence, and saves them with the photo', async () => {
    let list: unknown[] = []
    const calls = fakeServer({
      'GET /api/me': me, 'GET /api/goals': () => ({ body: list }),
      'POST /api/goals': () => { list = [goal('a', 'Run a race')]; return { status: 201, body: goal('a', 'Run a race') } },
      'PUT /api/goals/a/photo': {}, 'PUT /api/goals/a/pieces': {},
    })
    render(<App />)
    await fillGoal()
    await user.type(screen.getByLabelText('What do you want?'), 's')
    await user.click(kind('Do it every week'))
    for (const day of ['Monday', 'Wednesday', 'Friday']) expect(weekday(day)).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/Dimmer chose these days/)).toBeVisible()
    await user.click(weekday('Sunday'))
    expect(screen.getByText(/You chose these days/)).toBeVisible()
    await user.upload(screen.getByLabelText('Photo'), new File(['x'], 'me.jpg', { type: 'image/jpeg' }))
    await user.click(screen.getByRole('button', { name: 'Save goal' }))
    expect(await screen.findByRole('list', { name: 'To do today' })).toHaveTextContent('Run a race medium')
    expect(calls.find((c) => c.route === 'POST /api/goals')!.body).toEqual({
      kind: 'habit', days: [1, 3, 5, 7], title: 'Run a races', why: '', line: 'I run far and enjoy it.', stepLow: 'Walk for 10 minutes', stepMedium: 'Run 3 km, slowly', stepFull: 'Run 5 km',
      perWeek: 4, deadline: null, start: null, target: null, unit: '', topic: '', key: expect.stringMatching(/^[0-9a-f-]{36}$/),
    })
    expect(calls.some((c) => c.route === 'PUT /api/goals/a/pieces')).toBe(false)
    expect(calls.some((c) => c.route === 'PUT /api/goals/a/photo')).toBe(true)
  })

  it('does not add the same goal twice', async () => {
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Emergency fund', { kind: 'number', start: 0, target: 100 })] } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Goals' }))
    await user.click(screen.getByRole('button', { name: 'Add a goal' }))
    expect(screen.getByRole('button', { name: /^Emergency fund.*On your board/ })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Write my own goal' }))
    await user.type(screen.getByLabelText('What do you want?'), 'emergency fund')
    await user.click(screen.getByRole('button', { name: 'Save goal' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('You already have this goal.')
    expect(calls.some((c) => c.route === 'POST /api/goals')).toBe(false)
  })

  it('gives a goal a number', async () => {
    setCurrency('IDR')
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Save money')] }, 'PUT /api/goals/a': { body: goal('a', 'Save money') } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Goals' }))
    await user.click(screen.getByRole('button', { name: 'Edit Save money' }))
    await user.click(kind('Reach a number'))
    await user.click(screen.getByRole('button', { name: 'Save goal' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Fill in the number you want to reach.')
    expect(screen.getByLabelText('How much?')).toHaveFocus()
    await user.type(screen.getByLabelText('How much?'), '24.000.000')
    expect(screen.getByText(/From 0 to 24,000,000 IDR/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Save goal' }))
    await waitFor(() => expect(calls.find((c) => c.route === 'PUT /api/goals/a')?.body).toMatchObject({ kind: 'number', start: 0, target: 24000000, unit: 'IDR' }))
  })

  it('corrects the number so far', async () => {
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Save', { kind: 'number', start: 0, target: 100, value: 30, unit: 'IDR' })] }, 'PUT /api/goals/a': { body: goal('a', 'Save') }, 'POST /api/checkins': {} })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Goals' }))
    await user.click(screen.getByRole('button', { name: 'Edit Save' }))
    await user.clear(screen.getByLabelText('I have now'))
    await user.type(screen.getByLabelText('I have now'), '25')
    await user.click(screen.getByRole('button', { name: 'Save goal' }))
    await waitFor(() => expect(calls).toContainEqual({ route: 'POST /api/checkins', body: { items: [{ goalId: 'a', value: 25 }] } }))
  })

  it('reads the kind and the number from the name, until someone chooses', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [] } })
    render(<App />)
    const title = await ownGoal()
    await user.type(title, 'Baca 12 buku')
    expect(kind('Reach a number')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('How much?')).toHaveValue('12')
    await user.click(kind('Do it every week'))
    await user.type(title, ' tahun ini')
    expect(kind('Do it every week')).toHaveAttribute('aria-pressed', 'true')
  })

  it('only asks for a name first, and fills in the rest', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [] } })
    render(<App />)
    const title = await ownGoal()
    expect(screen.queryByRole('button', { name: 'Save goal' })).toBeNull() // nothing to save yet
    expect(screen.getAllByRole('textbox')).toEqual([title])
    await user.type(title, 'Lunasi utang')
    expect(title).toHaveFocus()
    await user.click(kind('Do it every week'))
    expect(screen.getByLabelText('On a low energy day')).toHaveValue('Look at what I still owe')
    await user.click(kind('Finish it step by step'))
    expect(screen.getByLabelText('Step 1')).not.toHaveValue('')
  })

  it('points at an empty field', async () => {
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A')] } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Goals' }))
    await user.click(screen.getByRole('button', { name: 'Edit A' }))
    await user.clear(screen.getByLabelText('On a low energy day'))
    await user.click(screen.getByRole('button', { name: 'Save goal' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Add a small step for low days.')
    expect(screen.getByLabelText('On a low energy day')).toHaveFocus()
    expect(calls.some((c) => c.route.startsWith('PUT'))).toBe(false)
  })

  it('edits the steps like a list, with dates', async () => {
    const old = goal('A', 'A', { kind: 'project', deadline: '2999-12-31', pieces: [piece('h', 'Plan', { heading: true }), piece('q', 'Pick a place', { due: '2999-03-14' }), piece('s', 'Save', { due: '2999-12-31' })] })
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [old] }, 'PUT /api/goals/A': { body: old }, 'PUT /api/goals/A/pieces': {} })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Goals' }))
    await user.click(screen.getByRole('button', { name: 'Edit A' }))
    await user.type(screen.getByLabelText('Step 1'), '{Enter}Pick the dates')
    expect(screen.getByLabelText('Step 2')).toHaveValue('Pick the dates')
    await user.click(screen.getByRole('button', { name: 'Remove Save' }))
    await user.click(screen.getByRole('button', { name: 'Add a step' }))
    await user.paste('1. Pack a bag\n2. Shoes')
    expect(screen.getByLabelText('Step 4')).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Add a step' }))
    await user.keyboard('{Backspace}')
    expect(screen.getByLabelText('Step 4')).toHaveFocus()
    await user.click(screen.getByRole('button', { name: /^Shoes: 31 Dec 2999, chosen by Dimmer/ })) // the last one ends on the last day
    expect(screen.getByRole('button', { name: '31 December 2999' })).toHaveFocus() // the month opens at its date
    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    await user.click(screen.getByRole('button', { name: '2 November 2999' }))
    expect(screen.getByRole('button', { name: /^Shoes: 2 Nov 2999, chosen by you/ })).toHaveFocus()
    expect(calls.some((c) => c.route.startsWith('PUT'))).toBe(false) // Enter never saves the goal
    await user.click(screen.getByRole('button', { name: 'Save goal' }))
    await waitFor(() => expect(calls).toContainEqual({ route: 'PUT /api/goals/A/pieces', body: { pieces: [
      { id: 'h', title: 'Plan', heading: true }, { id: 'q', title: 'Pick a place' }, { title: 'Pick the dates' }, { title: 'Pack a bag' }, { title: 'Shoes', due: '2999-11-02', own: true },
    ] } }))
  })

  it('puts away what another kind does not use, and gives it back', async () => {
    const old = goal('A', 'A', { kind: 'project', deadline: '2999-12-31', stepMedium: 'Do it', stepLow: 'Start', pieces: [piece('q', 'Pick a place'), piece('s', 'Save')] })
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [old] }, 'PUT /api/goals/A': { body: old } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Goals' }))
    await user.click(screen.getByRole('button', { name: 'Edit A' }))
    await user.click(screen.getByRole('button', { name: /^Do it every week/ }))
    expect(screen.queryByRole('heading', { name: 'Steps' })).toBeNull()
    expect(screen.queryByText('By when?')).toBeNull()
    expect(screen.getByText(/^Its 2 steps are put away, not deleted\..* no end date\.$/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: /^Finish it step by step/ }))
    expect(screen.getByLabelText('Step 2')).toHaveValue('Save')
    expect(screen.getByRole('button', { name: /31 December 2999/ })).toBeVisible()
    await user.click(screen.getByRole('button', { name: /^Do it every week/ }))
    await user.click(screen.getByRole('button', { name: 'Save goal' }))
    await waitFor(() => expect(calls.find((c) => c.route === 'PUT /api/goals/A')?.body).toMatchObject({ kind: 'habit', deadline: null }))
    expect(calls.some((c) => c.route.endsWith('/pieces'))).toBe(false) // they stay as they were
  })

  it('keeps the typed goal when the photo cannot be read', async () => {
    vi.mocked(photo.shrinkPhoto).mockRejectedValue(new Error('bad'))
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [] } })
    render(<App />)
    await fillGoal()
    await user.upload(screen.getByLabelText('Photo'), new File(['x'], 'me.heic', { type: 'image/heic' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("That photo couldn't be opened. Try a JPEG or PNG.")
    expect(screen.getByLabelText('What do you want?')).toHaveValue('Run a race')
  })

  it('waits for the photo before saving', async () => {
    let finish: (photo: Blob) => void = () => {}
    vi.mocked(photo.shrinkPhoto).mockReturnValue(new Promise((resolve) => { finish = resolve }))
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [] } })
    render(<App />)
    await fillGoal()
    await user.upload(screen.getByLabelText('Photo'), new File(['x'], 'me.jpg', { type: 'image/jpeg' }))
    expect(screen.getByRole('button', { name: 'Save goal' })).toBeDisabled()
    expect(screen.getByText('Preparing photo…')).toBeVisible()
    finish(new Blob(['jpeg']))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save goal' })).toBeEnabled())
  })

  it('keeps the first goal open until its photo is saved', async () => {
    let list: unknown[] = []
    let failPhoto: () => void = () => {}
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': () => ({ body: list }), 'POST /api/goals': () => { list = [goal('g', 'Run a race')]; return { status: 201, body: list[0] } } })
    const fetchGoals = globalThis.fetch
    vi.stubGlobal('fetch', (path: string, init: RequestInit) =>
      path.endsWith('/photo') ? new Promise((_, reject) => { failPhoto = () => reject(new TypeError('offline')) }) : fetchGoals(path, init))
    render(<App />)
    await fillGoal()
    await user.upload(screen.getByLabelText('Photo'), new File(['x'], 'me.jpg', { type: 'image/jpeg' }))
    await user.click(screen.getByRole('button', { name: 'Save goal' }))
    await waitFor(() => expect(list).toHaveLength(1))
    document.dispatchEvent(new Event('visibilitychange')) // a refresh now sees one goal
    await new Promise((resolve) => setTimeout(resolve, 50))
    failPhoto()
    expect(await screen.findByRole('alert')).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Your first goal' })).toBeVisible()
  })

  it('does not create the goal twice when only the photo failed', async () => {
    let photoWorks = false
    const calls = fakeServer({
      'GET /api/me': me, 'GET /api/goals': { body: [] },
      'PUT /api/goals/a/pieces': {}, 'POST /api/goals': { status: 201, body: goal('a', 'Run') }, 'PUT /api/goals/a': { body: goal('a', 'Run') },
      'PUT /api/goals/a/photo': () => (photoWorks ? {} : { status: 500, body: { message: 'Something went wrong on our side. Try again.' } }),
    })
    render(<App />)
    await fillGoal()
    await user.upload(screen.getByLabelText('Photo'), new File(['x'], 'me.jpg', { type: 'image/jpeg' }))
    await user.click(screen.getByRole('button', { name: 'Save goal' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong')
    photoWorks = true
    await user.click(screen.getByRole('button', { name: 'Save goal' }))
    await waitFor(() => expect(calls.filter((c) => c.route === 'PUT /api/goals/a/photo')).toHaveLength(2))
    expect(calls.filter((c) => c.route === 'POST /api/goals')).toHaveLength(1)
  })

  it('lets AI fill in the form, and saves only after that', async () => {
    const plan = { topic: 'travel', line: 'Tokyo waits for me.', stepLow: 'Look at one photo', stepMedium: 'Save a little', stepFull: 'Save more', hasNumber: true, start: 0, target: 24000000, unit: 'IDR',
      pieces: [{ title: 'Make a budget' }, { title: 'List the costs' }] }
    const calls = fakeServer({ 'GET /api/me': { body: { ...me.body, ai: true } }, 'GET /api/goals': { body: [] }, 'POST /api/plan': { body: plan },
      'POST /api/goals': { status: 201, body: goal('a', 'X') }, 'PUT /api/goals/a/pieces': {} })
    render(<App />)
    await user.type(await ownGoal(), 'Jepang 24 juta')
    await user.click(screen.getByRole('button', { name: 'Plan it with AI' }))
    expect(await screen.findByText(/Here is a plan/)).toBeVisible()
    expect(kind('Reach a number')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('How much?')).toHaveValue('24,000,000')
    expect(calls.some((c) => c.route === 'POST /api/goals')).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Save goal' }))
    await waitFor(() => expect(calls.find((c) => c.route === 'POST /api/goals')?.body).toMatchObject({ title: 'Jepang 24 juta', topic: 'travel', kind: 'number', target: 24000000 }))
  })

  it('keeps finished steps and the topic when AI plans a goal again', async () => {
    const old = goal('a', 'Jepang', { topic: 'travel', kind: 'project', pieces: [piece('q', 'Get a passport', { done: true }), piece('r', 'Get a visa')] })
    let answer: (body: unknown) => void = () => {}
    const calls = fakeServer({ 'GET /api/me': { body: { ...me.body, ai: true } }, 'GET /api/goals': { body: [old] }, 'PUT /api/goals/a': { body: old }, 'PUT /api/goals/a/pieces': {} })
    const others = globalThis.fetch
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => (url === '/api/plan' ? new Promise((done) => { answer = (body) => done(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })) }) : others(url, init)))
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Goals' }))
    await user.click(screen.getByRole('button', { name: /Edit/ }))
    await user.type(screen.getByLabelText('Goal'), '!')
    await user.click(screen.getByRole('button', { name: 'Plan it with AI' }))
    expect(screen.getByLabelText('Goal')).toBeDisabled()
    answer({ topic: 'travel', line: 'x', stepLow: 'l', stepMedium: 'm', stepFull: 'f', hasNumber: false, start: 0, target: 0, unit: '', pieces: [{ title: 'Choose the month' }, { title: 'Book' }] })
    expect(await screen.findByText(/Steps you finished are kept/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Save goal' }))
    await waitFor(() => expect(calls).toContainEqual({ route: 'PUT /api/goals/a/pieces', body: { pieces: [{ id: 'q', title: 'Get a passport' }, { title: 'Choose the month' }, { title: 'Book' }] } }))
    expect(calls.find((c) => c.route === 'PUT /api/goals/a')?.body).toMatchObject({ topic: 'travel' })
  })

  it('keeps what was typed when AI has no plan, and hides AI where it is off', async () => {
    fakeServer({ 'GET /api/me': { body: { ...me.body, ai: true } }, 'GET /api/goals': { body: [] }, 'POST /api/plan': { status: 502, body: { message: 'No plan right now.' } } })
    const first = render(<App />)
    await fillGoal()
    await user.click(screen.getByRole('button', { name: 'Plan it with AI' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No plan right now.')
    expect(screen.getByLabelText('What do you want?')).toHaveValue('Run a race')
    first.unmount()
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [] } })
    render(<App />)
    await fillGoal()
    expect(screen.queryByRole('button', { name: 'Plan it with AI' })).toBeNull()
  })
})

describe('today', () => {
  const free = { week: [] }

  it('switches the step with the energy level, then saves and undoes it', async () => {
    let steps = 4
    const list = () => ({ body: [goal('a', 'Job', { steps, doneToday: steps === 5 })] })
    const calls = fakeServer({
      'GET /api/me': me, 'GET /api/goals': list,
      'POST /api/goals/a/done': () => { steps = 5; return {} }, 'DELETE /api/goals/a/done': () => { steps = 4; return {} },
    })
    render(<App />)
    expect(await screen.findByText('Job medium')).toBeVisible()
    await user.click(energy('Low'))
    expect(screen.getByText('Job low')).toBeVisible()
    expect(energy('Low')).toHaveAttribute('aria-pressed', 'true')
    await user.click(tick('Job'))
    expect(await screen.findByText(/, 5 steps so far$/)).toBeVisible()
    expect(tick('Job')).toHaveAttribute('aria-checked', 'true')
    expect(calls).toContainEqual({ route: 'POST /api/goals/a/done', body: { level: 'low' } })
    await user.click(tick('Job'))
    await waitFor(() => expect(tick('Job')).toHaveAttribute('aria-checked', 'false'))
    expect(screen.getByText('Job low')).toBeVisible()
  })

  it('shows every goal planned for today, also past the third', async () => {
    const calls = fakeServer({
      'GET /api/me': me, 'POST /api/goals/D/done': {},
      'GET /api/goals': { body: [...['A', 'B', 'C', 'D'].map((t) => goal(t, t)), goal('E', 'E', free)] },
    })
    render(<App />)
    await screen.findByText('A medium')
    const list = screen.getByRole('list', { name: 'To do today' })
    expect(within(list).getAllByRole('checkbox').map((h) => h.textContent)).toEqual(['A mediumA', 'B mediumB', 'C mediumC', 'D mediumD'])
    await user.click(tick('D'))
    expect(calls).toContainEqual({ route: 'POST /api/goals/D/done', body: { level: 'medium' } })
  })

  it('ticks a goal of another day in the week', async () => {
    const calls = fakeServer({ 'GET /api/me': me, 'POST /api/goals/b/done': {}, 'GET /api/goals': { body: [goal('a', 'A'), goal('b', 'B', free)] } })
    render(<App />)
    const week = within(await screen.findByRole('region', { name: 'This week' }))
    expect(screen.queryByText('B medium')).toBeNull()
    await user.click(week.getAllByRole('checkbox', { name: /^B, / }).at(-1)!)
    expect(calls).toContainEqual({ route: 'POST /api/goals/b/done', body: { level: 'medium' } })
  })

  it('says so when no goal is planned', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A', free)] } })
    render(<App />)
    expect(await screen.findByText(/No goal is planned today/)).toBeVisible()
  })

  it('adds, ticks and removes a to-do of your own', async () => {
    let todos: { id: string }[] = []
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Run')] }, 'GET /api/todos': () => ({ body: todos }),
      'POST /api/todos': (body) => { todos = [{ ...(body as { id: string }) }]; return {} } })
    render(<App />)
    await user.type(await screen.findByLabelText('Add a to-do'), 'Buy shoes')
    await user.click(within(screen.getByRole('group', { name: 'For which goal?' })).getByRole('button', { name: 'Run' }))
    await user.keyboard('{Enter}')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    const box = await screen.findByRole('checkbox', { name: 'Buy shoes, Run' })
    const { id } = todos[0]!
    expect(calls).toContainEqual({ route: 'POST /api/todos', body: { id, title: 'Buy shoes', goalId: 'a' } })
    expect(screen.getByLabelText('Add a to-do')).toHaveValue('')
    fakeServer({ [`POST /api/todos/${id}/done`]: {}, [`DELETE /api/todos/${id}`]: {} })
    await user.click(box)
    await waitFor(() => expect(box).toHaveAttribute('aria-disabled', 'false'))
    expect(box).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Run medium, Run' })).not.toBeChecked()
    expect(screen.getByText('1 of 2 done')).toBeVisible() // a to-do doesn't finish the goal's step
    await user.click(screen.getByRole('button', { name: 'Remove: Buy shoes' }))
    await waitFor(() => expect(screen.queryByText('Buy shoes')).toBeNull())
  })

  it('tries the same to-do again after a failure', async () => {
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Run')] } })
    render(<App />)
    await user.type(await screen.findByLabelText('Add a to-do'), 'Call')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Check your connection')
    expect(screen.getByLabelText('Add a to-do')).toHaveValue('Call')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    const ids = await waitFor(() => { const all = calls.filter((c) => c.route === 'POST /api/todos').map((c) => (c.body as { id: string }).id); expect(all).toHaveLength(2); return all })
    expect(ids[0]).toBe(ids[1])
  })

  it('remembers a low day until midnight', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A')] } })
    const first = render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Low' }))
    first.unmount()
    render(<App />)
    expect(await screen.findByText('A low')).toBeVisible()
    localStorage.setItem('dimmer-energy', '2020-01-01|low')
    cleanup()
    render(<App />)
    expect(await screen.findByText('A medium')).toBeVisible()
  })

  it('always asks for more on a high day', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A'), goal('b', 'B', { stepFull: 'B medium' })] } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'High' }))
    expect(screen.getByText('A full')).toBeVisible()
    expect(screen.getByText('B medium')).toBeVisible()
    expect(screen.getAllByText(/^Then/).map((e) => e.textContent)).toEqual(['Then: a little more than usual'])
  })

  it('counts weeks in a row, and says what still keeps this one', async () => {
    let streak = { weeks: 6, kept: false, toGo: 1, past: ['kept', 'quiet', 'kept'] }
    let done = false
    fakeServer({
      'GET /api/me': me, 'GET /api/streak': () => ({ body: streak }), 'GET /api/goals': () => ({ body: [goal('a', 'A', { doneToday: done })] }),
      'POST /api/goals/a/done': () => { done = true; streak = { ...streak, weeks: 7, kept: true, toGo: 0 }; return {} },
    })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Goals' }))
    let box = within(screen.getByRole('region', { name: 'Streak' }))
    expect(await box.findByText('6 weeks in a row')).toBeVisible()
    expect(box.getByText('1 more step keeps this week.')).toBeVisible()
    expect(box.getByRole('img', { name: '2 of the 3 weeks before this one were kept' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Today' }))
    await user.click(tick('A'))
    await user.click(screen.getByRole('button', { name: 'Goals' }))
    box = within(screen.getByRole('region', { name: 'Streak' }))
    expect(await box.findByText('7 weeks in a row')).toBeVisible()
    expect(box.getByText('This week is safe.')).toBeVisible()
    expect(box.getByText(/: 1 step$/)).toBeInTheDocument()
  })

  it('never calls a streak it could not load a first week', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/streak': { status: 500, body: { message: 'x' } }, 'GET /api/goals': { body: [goal('a', 'A')] } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Goals' }))
    expect(await screen.findByRole('heading', { name: 'Your streak' })).toBeVisible()
  })

  it('starts again without calling it the first week', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/streak': { body: { weeks: 0, kept: false, toGo: 1, past: ['kept', 'quiet', 'quiet'] } }, 'GET /api/goals': { body: [goal('a', 'A')] } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Goals' }))
    expect(await screen.findByRole('heading', { name: 'A new start' })).toBeVisible()
  })

  it('does not ask for more steps than the week has room for', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/streak': { body: { weeks: 2, kept: false, toGo: 9, past: ['kept', 'kept'] } }, 'GET /api/goals': { body: [goal('a', 'A')] } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Goals' }))
    expect(await screen.findByText(/This one can be a quiet week/)).toBeVisible()
  })

  it('offers the next step, with 10 minutes of it on a low day', async () => {
    const next = piece('p1', 'Run 2 km', { due: '2999-01-01' })
    const calls = fakeServer({ 'GET /api/me': me, 'POST /api/goals/a/done': {}, 'GET /api/goals': { body: [goal('a', 'A', { next, pieces: [next, piece('p2', 'Run 3 km')] })] } })
    render(<App />)
    expect(await screen.findByText('Run 2 km')).toBeVisible()
    await user.click(energy('Low'))
    expect(screen.getByText('10 minutes on: Run 2 km')).toBeVisible()
    await user.click(energy('High')) // the same step, and the one after it
    expect(screen.getByText('Run 2 km')).toBeVisible()
    expect(screen.getByText('Then: Run 3 km')).toBeVisible()
    expect(screen.getByRole('checkbox', { name: 'Run 2 km, A. Then: Run 3 km' })).toBeVisible()
    await user.click(energy('Medium'))
    expect(screen.queryByText(/^Then/)).toBeNull()
    await user.click(tick('A'))
    expect(calls).toContainEqual({ route: 'POST /api/goals/a/done', body: { level: 'medium', pieceId: 'p1' } })
  })

  it('moves a step to another day', async () => {
    let week = goal('a', 'A').week
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': () => ({ body: [goal('a', 'A', { week }), goal('b', 'B')] }), 'POST /api/goals/a/move': () => { week = []; return {} } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Move: A' }))
    await user.click(within(screen.getByRole('group', { name: 'Move A to' })).getByRole('button', { name: 'Tomorrow' }))
    expect(await screen.findByText(/^A: moved to \w+/)).toBeVisible()
    expect(screen.queryByText('A medium')).toBeNull()
    expect(calls.find((c) => c.route === 'POST /api/goals/a/move')!.body).toEqual({ to: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) })
    expect(screen.getByText('B medium')).toBeVisible()
  })

  it('gives a step whose day has passed a new one', async () => {
    const next = piece('p1', 'Book', { due: '2020-03-14' })
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A', { kind: 'project', week: [], next, pieces: [next] })] }, 'POST /api/goals/a/move': {} })
    render(<App />)
    const late = await screen.findByRole('region', { name: 'Waiting for a new day' })
    expect(late).toHaveTextContent('A. 14 Mar 2020 has passed.')
    await user.click(within(late).getByRole('button', { name: 'Move it to today? A' }))
    expect(calls.find((c) => c.route === 'POST /api/goals/a/move')!.body).toEqual({ to: dateOf(new Date()) })
  })

  it('adds an amount: type it, or tap the suggestion', async () => {
    let added = 0
    const list = () => ({ body: [goal('a', 'Save', { kind: 'number', start: 0, target: 24e6, value: added, unit: 'IDR', lastAmount: 500000, added, doneToday: added > 0 })] })
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': list, 'POST /api/goals/a/amounts': (body) => { added += (body as { amount: number }).amount; return {} }, 'DELETE /api/goals/a/done': () => { added = 0; return {} } })
    render(<App />)
    const field = await screen.findByLabelText('Amount in IDR: Save')
    await user.type(field, '0{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent('Fill in a number above 0.')
    await user.clear(field)
    await user.type(field, '750.000{Enter}')
    expect(await screen.findByText('Added 750,000 IDR')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Add more: Save' }))
    await user.click(screen.getByRole('button', { name: 'Add 500,000 IDR: Save' }))
    expect(await screen.findByText('Added 1,250,000 IDR')).toBeVisible()
    const ids = calls.filter((c) => c.route === 'POST /api/goals/a/amounts').map((c) => (c.body as { id: string }).id)
    expect(new Set(ids).size).toBe(2)
    await user.click(tick('Save'))
    expect(await screen.findByLabelText('Amount in IDR: Save')).toBeVisible()
  })

  it('shows a saved amount, also when the goals cannot be loaded after it', async () => {
    let away = false
    const list = [goal('a', 'Save', { kind: 'number', start: 0, target: 1000, value: 0, unit: 'IDR' })]
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': () => (away ? { status: 503, body: { message: 'Away' } } : { body: list }), 'POST /api/goals/a/amounts': () => { away = true; return {} } })
    render(<App />)
    await user.type(await screen.findByLabelText('Amount in IDR: Save'), '50{Enter}')
    expect(await screen.findByText('Added 50 IDR')).toBeVisible()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(calls.filter((c) => c.route === 'POST /api/goals/a/amounts')).toHaveLength(1)
  })

  it('lets someone leave when a plan could not be saved', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A')] }, 'POST /api/goals': { status: 422, body: { message: 'You have 20 goals. Remove one first.' } } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Goals' }))
    await user.click(screen.getByRole('button', { name: 'Add a goal' }))
    await choose('Emergency fund')
    await begin()
    expect(await screen.findByRole('alert')).toHaveTextContent('You have 20 goals')
    await user.click(screen.getByRole('button', { name: 'Back' })) // to the question
    await user.click(await screen.findByRole('button', { name: 'Back' })) // to the ideas
    await screen.findByRole('searchbox')
    await user.click(await screen.findByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeVisible()
  })

  it('ticks a step for yesterday, and takes it back', async () => {
    const now = new Date()
    const yesterday = dateOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))
    let done = false
    const calls = fakeServer({
      'GET /api/me': me,
      'GET /api/goals': () => ({ body: [goal('a', 'A', { yesterday: { done, step: done ? 'First' : '' }, kind: 'project', next: piece('p', 'First') }), goal('b', 'B')] }),
      'POST /api/goals/a/done': () => { done = true; return {} },
      [`DELETE /api/goals/a/done?day=${yesterday}`]: () => { done = false; return {} },
    })
    render(<App />)
    await screen.findByText(/forgot to tick/)
    const cell = () => within(screen.getByRole('region', { name: 'This week' })).getAllByRole('checkbox', { name: /^A, / })[0]!
    await user.click(cell())
    await waitFor(() => expect(cell()).toBeChecked())
    expect(calls).toContainEqual({ route: 'POST /api/goals/a/done', body: { level: 'medium', pieceId: 'p', day: yesterday } })
    await waitFor(() => expect(cell()).toHaveAttribute('aria-disabled', 'false'))
    await user.click(cell())
    await waitFor(() => expect(cell()).not.toBeChecked())
  })

  it('goes on with a goal that is all done, without asking again', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A', { start: 0, target: 10, value: 10 })] } })
    const view = render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Not yet' }))
    expect(screen.queryByRole('button', { name: 'I reached this goal' })).toBeNull()
    view.unmount()
    render(<App />)
    await screen.findByRole('list', { name: 'To do today' })
    expect(screen.queryByRole('button', { name: 'I reached this goal' })).toBeNull()
  })

  it('says nothing about yesterday when it was all done', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A', { yesterday: { done: true, step: 'x' } })] } })
    render(<App />)
    await screen.findByRole('list', { name: 'To do today' })
    expect(screen.queryByRole('region', { name: 'Yesterday' })).toBeNull()
  })

  it('takes a break, and comes back from it', async () => {
    const now = new Date()
    const last = dateOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 6))
    let until = ''
    const calls = fakeServer({
      'GET /api/me': () => ({ body: { ...me.body, breakUntil: until } }),
      'GET /api/goals': () => ({ body: [goal('a', 'A', { started: '2026-01-01', ...(until ? { week: [] } : {}) })] }),
      'PUT /api/break': (body) => { until = (body as { until: string }).until; return {} },
      'DELETE /api/break': () => { until = ''; return {} },
    })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Goals' }))
    await user.click(await screen.findByRole('button', { name: 'Take a break' }))
    await user.click(screen.getByRole('button', { name: 'Start my break' }))
    expect(await screen.findByText(/You are on a break until/)).toBeVisible()
    expect(calls).toContainEqual({ route: 'PUT /api/break', body: { until: last } })
    expect(screen.getByText('It waits until your break is over.')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Today' }))
    expect(screen.getByText(/You are on a break until/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Look back, one minute' })).toBeNull()
    expect(screen.queryByText(/No goal is planned today/)).toBeNull()
    await user.click(screen.getByRole('button', { name: "I'm back" }))
    await waitFor(() => expect(screen.queryByText(/You are on a break until/)).toBeNull())
    await user.click(screen.getByRole('button', { name: 'Goals' }))
    expect(await screen.findByRole('button', { name: 'Take a break' })).toBeVisible()
  })

  it('does not show a day as planned while a tick on a free day is taken back', async () => {
    let doneToday = false
    let answer = () => {}
    const today = dateOf(new Date())
    const list = () => ({ body: [goal('a', 'Shop', { kind: 'project', usual: [], doneToday, week: doneToday ? [{ date: today, done: true }] : [] })] })
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': list, 'POST /api/goals/a/done': () => { doneToday = true; return {} },
      'DELETE /api/goals/a/done': () => new Promise((resolve) => { answer = () => { doneToday = false; resolve({}) } }) })
    render(<App />)
    const cell = async () => within(await screen.findByRole('region', { name: 'This week' })).getByRole('checkbox', { name: /^Shop, / })
    expect(await cell()).toHaveAttribute('data-mark', 'none')
    await user.click(await cell())
    await waitFor(async () => expect(await cell()).toHaveAttribute('data-mark', 'done'))
    await waitFor(async () => expect(await cell()).toHaveAttribute('aria-disabled', 'false'))
    await user.click(await cell())
    expect(await cell()).toHaveAttribute('data-mark', 'none') // the server has not answered yet
    answer()
    await waitFor(async () => expect(await cell()).toHaveAttribute('aria-disabled', 'false'))
    expect(await cell()).toHaveAttribute('data-mark', 'none')
  })

  it('offers to finish a goal that is all done, and can put it back', async () => {
    let reached: string | null = null
    const calls = fakeServer({
      'GET /api/me': me,
      'GET /api/goals': () => ({ body: [goal('a', 'A', { start: 0, target: 10, value: 10, reached, week: [] }), goal('b', 'B')] }),
      'POST /api/goals/a/reached': () => { reached = '2027-03-01'; return {} },
      'DELETE /api/goals/a/reached': () => { reached = null; return {} },
    })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'I reached this goal' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'I reached this goal' })).toBeNull())
    expect(screen.queryByRole('button', { name: 'Do something extra' })).toBeNull() // it asks for nothing more
    await user.click(screen.getByRole('button', { name: 'Goals' }))
    await user.click(within(screen.getByRole('list', { name: 'Goals' })).getByRole('button', { name: /^A/ }))
    expect(screen.getByText(/^Reached on /)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Put A back in my plan' }))
    expect(await screen.findByRole('button', { name: 'I reached A' })).toBeVisible()
    expect(calls.some((c) => c.route === 'DELETE /api/goals/a/reached')).toBe(true)
  })

  it('counts the week, and only today and yesterday can be tapped', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 13, 9) }) // a Wednesday
    try {
      const week = ['2027-01-11', '2027-01-13', '2027-01-15'].map((date, i) => ({ date, done: i === 0 }))
      fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A', { week, started: '2027-01-01' }), goal('b', 'B', { week: [], started: '2027-01-13' })] } })
      render(<App />)
      const table = within(await screen.findByRole('region', { name: 'This week' }))
      expect(table.getByText('1 of 3 done this week')).toBeVisible()
      expect(table.getAllByRole('checkbox').map((c) => c.getAttribute('aria-label'))).toEqual(['A, Tuesday 12 January', 'A, Wednesday 13 January', 'B, Wednesday 13 January']) // B started today
      expect(table.getByText('Friday 15 January: planned')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Look back on earlier weeks' }))
      expect(await screen.findByRole('button', { name: 'Previous week' })).toBeVisible()
    } finally {
      vi.useRealTimers()
    }
  })

  it('can still tick Sunday on a Monday', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 11, 9) })
    try {
      fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A', { week: [], started: '2027-01-01', yesterday: { done: true, step: 'A medium' } })] } })
      render(<App />)
      const table = within(await screen.findByRole('region', { name: 'This week' }))
      expect(table.getByRole('checkbox', { name: 'A, Sunday 10 January' })).toBeChecked()
      expect(table.getByText('Nothing is planned this week.')).toBeVisible() // Sunday was last week
    } finally {
      vi.useRealTimers()
    }
  })

  it('adds an amount for yesterday in the week', async () => {
    const now = new Date()
    const yesterday = dateOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Save', { kind: 'number', week: [], start: 0, target: 100, unit: 'IDR', started: '2020-01-01' })] }, 'POST /api/goals/a/amounts': {} })
    render(<App />)
    const table = within(await screen.findByRole('region', { name: 'This week' }))
    await user.click(table.getAllByRole('button', { name: /^Save, .*: Add an amount/ })[0]!)
    await user.type(table.getByLabelText('Amount in IDR: Save'), '5{Enter}')
    await waitFor(() => expect(calls.find((c) => c.route === 'POST /api/goals/a/amounts')?.body).toMatchObject({ amount: 5, day: yesterday }))
    await waitFor(() => expect(table.queryByLabelText('Amount in IDR: Save')).toBeNull())
  })

  it('explains a screen once', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A')] } })
    const view = render(<App />)
    await user.click(within(await screen.findByRole('complementary', { name: 'Hint' })).getByRole('button', { name: 'Got it' }))
    expect(screen.queryByRole('complementary', { name: 'Hint' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Goals' }))
    expect(screen.getByRole('complementary', { name: 'Hint' })).toHaveTextContent('Tap a goal')
    view.unmount()
    render(<App />)
    await screen.findByRole('button', { name: 'Goals' })
    await user.click(screen.getByRole('button', { name: 'Goals' }))
    expect(screen.queryByRole('complementary', { name: 'Hint' })).toBeNull()
  })

  it('says next to the goal that saving failed', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A'), goal('b', 'B')] } })
    render(<App />)
    await screen.findByText('B medium')
    await user.click(tick('B'))
    const item = screen.getByText('B medium').closest('li')!
    expect(await within(item).findByRole('alert')).toHaveTextContent('Check your connection')
    expect(tick('B')).toHaveAttribute('aria-checked', 'false')
  })

  it('colors the photo at once and keeps it while the answer is on its way', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A'), goal('b', 'B')] } })
    render(<App />)
    await screen.findByText('A medium')
    let finish: () => void = () => {}
    const list = [goal('a', 'A', { doneToday: true }), goal('b', 'B', { doneToday: true })]
    vi.stubGlobal('fetch', (path: string, init: RequestInit) => {
      if (path === '/api/streak') return Promise.reject(new TypeError('offline'))
      if (init.method !== 'POST') return Promise.resolve(new Response(JSON.stringify(list)))
      return path.includes('/a/') ? new Promise((resolve) => { finish = () => resolve(new Response(null, { status: 204 })) }) : Promise.resolve(new Response(null, { status: 204 }))
    })
    await user.click(tick('A'))
    expect(tick('A')).toHaveAttribute('aria-checked', 'true')
    await user.click(tick('B')) // its answer already says that A is done too
    await waitFor(() => expect(tick('B')).toHaveAttribute('aria-disabled', 'false'))
    expect(tick('A')).toHaveAttribute('aria-checked', 'true')
    expect(tick('A')).toHaveAttribute('aria-disabled', 'true')
    finish()
    await waitFor(() => expect(tick('A')).toHaveAttribute('aria-disabled', 'false'))
    expect(tick('A')).toHaveAttribute('aria-checked', 'true')
  })

  it('counts each step as soon as it is saved, before the goals are loaded again', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A', { steps: 4 }), goal('b', 'B')] } })
    render(<App />)
    await screen.findByText('A medium')
    let finish: () => void = () => {}
    vi.stubGlobal('fetch', (path: string, init: RequestInit) => new Promise((resolve) => {
      if (init.method === 'POST' && path.includes('/a/')) finish = () => resolve(new Response(null, { status: 204 }))
      else if (init.method === 'POST') resolve(new Response(null, { status: 204 }))
    }))
    await user.click(tick('A'))
    expect(tick('A')).toHaveAttribute('aria-disabled', 'true')
    expect(tick('A')).toHaveFocus()
    await user.click(tick('B'))
    expect(await screen.findByText(/, 1 step so far$/)).toBeVisible()
    finish()
    expect(await screen.findByText(/, 5 steps so far$/)).toBeVisible()
  })

  it('keeps a saved step when only loading the goals fails', async () => {
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A')] } })
    render(<App />)
    await screen.findByText('A medium')
    vi.stubGlobal('fetch', (_: string, init: RequestInit) => (init.method === 'POST' ? Promise.resolve(new Response(null, { status: 204 })) : Promise.reject(new TypeError('offline'))))
    await user.click(tick('A'))
    expect(await screen.findByText(/No connection/)).toBeVisible()
    expect(tick('A')).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(calls.map((c) => c.route)).toEqual(['GET /api/me', 'GET /api/goals', 'GET /api/todos', 'GET /api/board'])
  })

  it('never lets a slow older answer undo a newer one', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A'), goal('b', 'B')] } })
    render(<App />)
    await screen.findByText('A medium')
    const answers: ((goals: unknown) => void)[] = []
    vi.stubGlobal('fetch', (path: string, init: RequestInit) => (path === '/api/streak' ? Promise.reject(new TypeError('offline')) : path === '/api/todos' ? Promise.resolve(new Response('[]')) : init.method === 'POST'
      ? Promise.resolve(new Response(null, { status: 204 }))
      : new Promise((resolve) => { answers.push((goals) => resolve(new Response(JSON.stringify(goals)))) })))
    await user.click(tick('A'))
    await user.click(tick('B'))
    await waitFor(() => expect(answers).toHaveLength(2))
    answers[1]!([goal('a', 'A', { doneToday: true }), goal('b', 'B', { doneToday: true })])
    await waitFor(() => expect(tick('B')).toHaveAttribute('aria-checked', 'true'))
    answers[0]!([goal('a', 'A', { doneToday: true }), goal('b', 'B')])
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(tick('A')).toHaveAttribute('aria-checked', 'true')
    expect(tick('B')).toHaveAttribute('aria-checked', 'true')
  })

  it('offers to turn reminders on, and explains when they are blocked', async () => {
    vi.mocked(push.reminderState).mockResolvedValue('off')
    const enable = vi.spyOn(push, 'enableReminders').mockResolvedValue('blocked')
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Job')] } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Turn on reminders' }))
    expect(enable).toHaveBeenCalledWith('key')
    expect(await screen.findByText(/Notifications are blocked/)).toBeVisible()
  })
})

describe('board and goals', () => {
  const four = () => ['A', 'B', 'C', 'D'].map((t, i) => goal(t, t, { steps: i, photoVersion: i }))
  async function open(tab: string, goals = four(), routes = {}) {
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: goals }, ...routes })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: tab }))
    return calls
  }

  it('shows the vision board with every sentence on it', async () => {
    window.history.replaceState(null, '', '/')
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [...four(), goal('E', 'E', { line: '' })] } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Board' }))
    const board = screen.getByRole('region', { name: 'Vision board' })
    for (const words of ['A line', 'B line', 'C line', 'D line', 'E', 'Small steps count.']) expect(within(board).getAllByText(words)[0]).toBeVisible()
    expect(board.querySelectorAll('img[src^="/api/goals/"]')).toHaveLength(3) // one's own photos are on it
    const order = () => within(board).getAllByRole('listitem').map((li) => li.textContent)
    const before = order()
    await user.click(within(board).getByRole('button', { name: 'Mix it up' }))
    expect(order()).not.toEqual(before)
    expect([...order()].sort()).toEqual([...before].sort())

    await user.click(within(board).getByRole('button', { name: 'C line' }))
    expect(screen.getByRole('heading', { name: 'C line' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Open this goal' }))
    expect(screen.getByRole('button', { name: /^C/ })).toHaveAttribute('aria-expanded', 'true')
    await back() // the phone's own button
    expect(await screen.findByRole('heading', { name: 'C line' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('region', { name: 'Vision board' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('list', { name: 'To do today' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()
  })

  describe('arranged by hand', () => {
    const pinned = (calls: Call[]) => calls.filter((c) => c.route === 'PUT /api/board').map((c) => (c.body as { pins: SavedPin[] | null }).pins)
    const names = () => within(screen.getByRole('region', { name: 'Arrange your board' })).getAllByRole('listitem').map((li) => within(li).getByRole('button').getAttribute('aria-label'))
    async function arrange(routes = {}, board: Arranged = { pins: null, photos: [] }) {
      const calls = await open('Board', [goal('A', 'A'), goal('B', 'B')], { 'GET /api/board': { body: board }, 'PUT /api/board': {}, ...routes })
      await user.click(screen.getByRole('button', { name: 'Arrange' }))
      return calls
    }

    it('trades places, changes a size, takes something off and puts it back', async () => {
      const calls = await arrange()
      const before = names()
      await user.click(screen.getByRole('button', { name: 'A line' }))
      expect(screen.getByRole('button', { name: 'A line' })).toHaveAttribute('aria-pressed', 'true')
      await user.click(screen.getByRole('button', { name: 'B line' }))
      const swapped = before.map((n) => (n === 'A line' ? 'B line' : n === 'B line' ? 'A line' : n))
      expect(names()).toEqual(swapped) // and nothing else moved
      await waitFor(() => expect(pinned(calls)).toHaveLength(1))

      await user.click(screen.getByRole('button', { name: 'A line' }))
      await user.click(screen.getByRole('button', { name: 'Taller' }))
      await user.click(screen.getByRole('button', { name: 'Take off' }))
      expect(within(screen.getByRole('region', { name: 'Arrange your board' })).queryByRole('button', { name: 'A line' })).toBeNull()
      await waitFor(() => expect(pinned(calls).at(-1)!.at(-1)).toMatchObject({ id: 'say-A', height: 1.7, off: true }))
      await user.click(screen.getByRole('button', { name: 'Put back: A line' }))
      await waitFor(() => expect(pinned(calls).at(-1)![0]).toMatchObject({ id: 'say-A' }))

      await user.click(screen.getByRole('button', { name: 'Taller' })) // it is still chosen
      await user.keyboard('{Escape}')
      await user.click(screen.getByRole('button', { name: 'Done' }))
      // It stays like this: no mixing any more.
      expect(await screen.findByRole('region', { name: 'Vision board' })).toBeVisible()
      expect(screen.queryByRole('button', { name: 'Mix it up' })).toBeNull()
      expect(pinned(calls).at(-1)![0]).toMatchObject({ id: 'say-A', height: 1.9 })
    })

    it('waits for the newest board before it can be arranged', async () => {
      await open('Board', [goal('A', 'A')])
      cleanup() // the next visit starts with the copy on this phone
      let answer = () => {}
      const calls = fakeServer({
        'GET /api/me': me, 'GET /api/goals': { body: [goal('A', 'A')] }, 'PUT /api/board': {},
        'GET /api/board': () => new Promise((done) => { answer = () => done({ body: { pins: [{ id: 'say-A', height: 1.5 }], photos: [] } }) }),
      })
      render(<App />)
      await user.click(await screen.findByRole('button', { name: 'Board' }))
      expect(screen.getByRole('button', { name: 'Arrange' })).toBeDisabled()
      await waitFor(() => expect(calls.some((c) => c.route === 'GET /api/board')).toBe(true))
      answer()
      await waitFor(() => expect(screen.getByRole('button', { name: 'Arrange' })).toBeEnabled())
      expect(screen.queryByRole('button', { name: 'Mix it up' })).toBeNull() // arranged on another phone
      expect(pinned(calls)).toHaveLength(0)
    })

    it('drops one picture on another', async () => {
      const calls = await arrange()
      const pin = (name: string) => screen.getByRole('button', { name }).closest('li')!
      const dataTransfer = { setData: () => {} }
      const before = names()
      fireEvent.dragStart(pin('A line'), { dataTransfer })
      fireEvent.drop(pin('B line'), { dataTransfer })
      expect(names()).toEqual(before.map((n) => (n === 'A line' ? 'B line' : n === 'B line' ? 'A line' : n)))
      await waitFor(() => expect(pinned(calls)).toHaveLength(1))
    })

    it('adds and deletes a sentence and a photo', async () => {
      const id = '00000000-0000-4000-8000-000000000001'
      vi.spyOn(crypto, 'randomUUID').mockReturnValue(id)
      const calls = await arrange({ 'PUT /api/preferences': {}, [`PUT /api/board/photos/${id}`]: {}, [`DELETE /api/board/photos/${id}`]: {} })
      await user.click(screen.getByRole('button', { name: 'Add words' }))
      await user.type(screen.getByLabelText('Your words'), 'Calm.{Enter}')
      await waitFor(() => expect(names()).toContain('Calm.'))
      expect(calls).toContainEqual({ route: 'PUT /api/preferences', body: { remindAt: '19:30', boardLines: ['Small steps count.', 'Calm.'] } })

      await user.upload(screen.getByLabelText('Your photos'), new File(['x'], 'me.jpg', { type: 'image/jpeg' }))
      await waitFor(() => expect(names()).toContain('A photo of yours'))
      await waitFor(() => expect(pinned(calls).at(-1)![0]!.id).toBe(`own-${id}`))

      // One new photo can get words right away; without any it stays as it is.
      await user.type(await screen.findByLabelText('Your words'), 'Me, rested{Enter}')
      await waitFor(() => expect(pinned(calls).at(-1)![0]).toMatchObject({ id: `own-${id}`, text: 'Me, rested' }))
      await user.click(screen.getByRole('button', { name: 'Me, rested' }))
      await user.click(screen.getByRole('button', { name: 'Change words' }))
      await user.clear(screen.getByLabelText('Your words'))
      await user.click(screen.getByRole('button', { name: 'Save' }))
      await waitFor(() => expect(pinned(calls).at(-1)![0]).not.toHaveProperty('text'))

      await user.click(screen.getByRole('button', { name: 'A photo of yours' }))
      await user.click(screen.getByRole('button', { name: 'Delete' }))
      expect(calls.some((c) => c.route.startsWith('DELETE'))).toBe(false)
      await user.click(screen.getByRole('button', { name: 'Delete this photo for good' }))
      await waitFor(() => expect(names()).not.toContain('A photo of yours'))
      expect(calls.some((c) => c.route === `DELETE /api/board/photos/${id}`)).toBe(true)

      await user.click(screen.getByRole('button', { name: 'Calm.' }))
      await user.click(screen.getByRole('button', { name: 'Delete' }))
      await waitFor(() => expect(names()).not.toContain('Calm.'))
      expect(calls).toContainEqual({ route: 'PUT /api/preferences', body: { remindAt: '19:30', boardLines: ['Small steps count.'] } })
    })

    it('writes words straight from the board, and changes them in their place', async () => {
      const calls = await open('Board', [goal('A', 'A'), goal('B', 'B')], { 'PUT /api/board': {}, 'PUT /api/preferences': {}, 'PUT /api/goals/A': (body: unknown) => ({ body: { ...(body as object), pieces: null } }) }) // like the real server
      await user.click(screen.getByRole('button', { name: 'Add words' }))
      await user.type(screen.getByLabelText('Your words'), 'Calm.{Enter}')
      await waitFor(() => expect(names()).toContain('Calm.'))

      const before = names()
      const rename = async (from: string, to: string) => {
        await user.click(screen.getByRole('button', { name: from }))
        await user.click(screen.getByRole('button', { name: 'Change words' }))
        expect(screen.getByLabelText('Your words')).toHaveValue(from)
        await user.clear(screen.getByLabelText('Your words'))
        await user.type(screen.getByLabelText('Your words'), `${to}{Enter}`)
        await waitFor(() => expect(names()).toContain(to))
      }
      await rename('Calm.', 'Rest.')
      await rename('A line', 'I can.') // the words on a goal's photo

      await user.click(screen.getByRole('button', { name: 'Rest.' }))
      await user.click(screen.getByRole('button', { name: 'Change words' }))
      await user.click(screen.getByRole('button', { name: 'B line' })) // another one is chosen, and nothing moves
      expect(screen.getByRole('button', { name: 'B line' })).toHaveAttribute('aria-pressed', 'true')
      await user.click(screen.getByRole('button', { name: 'Change words' }))
      await user.keyboard('{Escape}')
      expect(screen.queryByLabelText('Your words')).toBeNull()
      expect(names()).toEqual(before.map((n) => (n === 'Calm.' ? 'Rest.' : n === 'A line' ? 'I can.' : n)))
      expect(calls.filter((c) => c.route === 'PUT /api/preferences').at(-1)!.body).toEqual({ remindAt: '19:30', boardLines: ['Small steps count.', 'Rest.'] })
      expect(calls.find((c) => c.route === 'PUT /api/goals/A')!.body).toMatchObject({ title: 'A', line: 'I can.', stepLow: 'A low' })
      await user.click(screen.getByRole('button', { name: 'Done' }))
      expect(within(await screen.findByRole('region', { name: 'Vision board' })).getByRole('button', { name: 'I can.' })).toBeVisible()
    })

    it('puts words on any photo, on the board and on the picture', async () => {
      const draw = vi.spyOn(poster, 'drawPoster').mockResolvedValue(new Blob(['x']))
      const calls = await arrange({}, { pins: [{ id: 'photo-A', height: 1.2 }, { id: 'fill-1', height: 1.5, photo: 'peony' }], photos: [] })
      for (const [name, words] of [['A, picture', 'Slowly.'], ['A picture', 'Soft days']] as const) {
        await user.click(screen.getByRole('button', { name }))
        await user.click(screen.getByRole('button', { name: 'Add words' }))
        await user.type(screen.getByLabelText('Your words'), `${words}{Enter}`)
      }
      await waitFor(() => expect(pinned(calls).at(-1)).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'photo-A', text: 'Slowly.' }), expect.objectContaining({ id: 'fill-1', photo: 'peony', text: 'Soft days' })])))
      await user.click(screen.getByRole('button', { name: 'Slowly.' }))
      await user.click(screen.getByRole('button', { name: 'Take off' }))
      await user.click(screen.getByRole('button', { name: 'Put back: Slowly.' })) // with its words
      await user.keyboard('{Escape}')
      await user.click(screen.getByRole('button', { name: 'Done' }))
      const shown = within(await screen.findByRole('region', { name: 'Vision board' }))
      expect(shown.getByText('Soft days')).toBeVisible()
      expect(shown.getByRole('button', { name: 'Slowly.' })).toBeVisible()
      await user.click(screen.getByRole('button', { name: 'Share' }))
      expect(await screen.findByRole('button', { name: 'Soft days' })).toBeVisible()
      expect(draw.mock.lastCall![0]).toContainEqual(expect.objectContaining({ id: 'photo-A', text: 'Slowly.' }))
    })

    it('says when it is not saved, and tries again', async () => {
      let working = false
      const calls = await arrange({ 'PUT /api/board': () => (working ? {} : { status: 500, body: { message: 'Something went wrong on our side. Try again.' } }) })
      await user.click(screen.getByRole('button', { name: 'A line' }))
      await user.click(screen.getByRole('button', { name: 'B line' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side')
      await user.click(screen.getByRole('button', { name: 'Done' }))
      expect(screen.getByRole('region', { name: 'Arrange your board' })).toBeVisible() // it doesn't leave as if all were well
      working = true
      await user.click(screen.getByRole('button', { name: 'Try again' }))
      await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
      await user.click(screen.getByRole('button', { name: 'Done' }))
      expect(await screen.findByRole('region', { name: 'Vision board' })).toBeVisible()
      expect(pinned(calls)).toHaveLength(2)
    })

    it('goes back to a new order every day', async () => {
      const calls = await arrange({}, { pins: [{ id: 'say-B', height: 1.5 }], photos: [] })
      await user.click(screen.getByRole('button', { name: 'Let Dimmer arrange it' }))
      await user.click(screen.getByRole('button', { name: 'Yes, mix it every day' }))
      expect(await screen.findByRole('button', { name: 'Mix it up' })).toBeVisible()
      expect(pinned(calls)).toEqual([null])
    })
  })

  it('shows the breakdown and ticks a piece', async () => {
    const small = piece('s1', 'Run 2 km', { due: '2999-03-14' })
    const steps = [piece('b1', 'Run 3 km', { heading: true }), small, piece('s2', 'Run 3 km slowly', { done: true })]
    const calls = await open('Goals', [goal('A', 'A', { kind: 'project', pieces: steps, next: small, deadline: '2999-12-31' })], { 'POST /api/pieces/s1/done': {} })
    expect(screen.getAllByText('1 of 2 steps done')[0]).toBeVisible()
    expect(screen.getByRole('checkbox', { name: 'Run 3 km slowly' })).toBeChecked()
    await user.click(screen.getByRole('checkbox', { name: 'Run 2 km' }))
    expect(calls.some((c) => c.route === 'POST /api/pieces/s1/done')).toBe(true)
  })

  it('moves a goal down by sending the whole order', async () => {
    const calls = await open('Goals', four().slice(0, 3), { 'PUT /api/goals/order': {} })
    expect(screen.queryByRole('button', { name: 'More important: A' })).toBeNull() // with more goals none is open at first
    await user.click(within(screen.getByRole('list', { name: 'Goals' })).getByRole('button', { name: /^A/ }))
    expect(screen.getByRole('button', { name: 'More important: A' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Less important: A' }))
    expect(calls).toContainEqual({ route: 'PUT /api/goals/order', body: { ids: ['B', 'A', 'C'] } })
  })

  it('keeps the breakdown when only something else is edited', async () => {
    const calls = await open('Goals', [goal('A', 'A', { pieces: [piece('p', 'Step', { done: true })] })], { 'PUT /api/goals/A': { body: goal('A', 'A') } })
    await user.click(screen.getByRole('button', { name: 'Edit A' }))
    expect(screen.getByLabelText('Step 1')).toHaveValue('Step')
    await user.type(screen.getByLabelText('Goal'), '!')
    await user.click(screen.getByRole('button', { name: 'Save goal' }))
    await waitFor(() => expect(calls.find((c) => c.route === 'PUT /api/goals/A')?.body).toMatchObject({ title: 'A!', stepLow: 'A low', line: 'A line' }))
    expect(calls.some((c) => c.route.endsWith('/pieces'))).toBe(false)
  })

  it('puts an arrow on what opens a goal, and on nothing else', async () => {
    await open('Board', four().slice(0, 2))
    const pins = [...screen.getByRole('region', { name: 'Vision board' }).querySelectorAll('.pin')]
    const arrows = pins.map((p) => p.querySelector('.opens') !== null)
    expect(arrows).toContain(true)
    expect(arrows).toContain(false)
    expect(arrows).toEqual(pins.map((p) => p.querySelector('button') !== null))
  })

  it('asks before deleting a goal', async () => {
    const calls = await open('Goals', four(), { 'DELETE /api/goals/A': {} })
    await user.click(within(screen.getByRole('list', { name: 'Goals' })).getByRole('button', { name: /^A/ }))
    await user.click(screen.getByRole('button', { name: 'Edit A' }))
    await user.click(screen.getByRole('button', { name: 'Delete goal' }))
    expect(calls.some((c) => c.route.startsWith('DELETE'))).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Delete A and its 0 steps' }))
    await waitFor(() => expect(calls.some((c) => c.route === 'DELETE /api/goals/A')).toBe(true))
  })
})

describe('review', () => {
  const row = (goalId: string, more = {}) => ({ goalId, verdict: 'unknown', before: null, after: null, expected: null, pace: '', value: null, change: null, done: 0, planned: 3, ...more })
  const goals = [goal('a', 'Save', { start: 0, target: 100, unit: 'IDR', value: 20 }), goal('b', 'Read')]
  const week = { from: '2020-01-06', to: '2020-01-12', earlier: true, later: false, advice: { goalId: 'a', otherId: 'b' }, notes: [],
    goals: [row('a', { verdict: 'further', before: 0.3, after: 0.2, expected: 0.5, pace: 'behind', value: 20, change: -10, done: 1 }), row('b', { verdict: 'closer', done: 3 })] }

  async function openReview(routes = {}) {
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: goals }, 'GET /api/review?period=week': { body: week }, ...routes })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Goals' }))
    await user.click(screen.getByRole('button', { name: 'Am I closer?' }))
    await screen.findByText('1 closer, 1 further away')
    return calls
  }

  it('says for each goal whether it came closer, by priority', async () => {
    await openReview()
    const rows = within(screen.getByRole('list', { name: 'Goals by priority' })).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('SaveFurther away20 IDR of 100 IDR, −10 IDR this weekBehind: an even pace would be at 50 IDR1 of 3 steps')
    expect(rows[1]).toHaveTextContent('ReadCloser3 of 3 steps')
  })

  it('protects the first goal, and opens it to change', async () => {
    await openReview()
    expect(screen.getByText(/Save matters more to you than Read/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Make its steps smaller' }))
    expect(screen.getByRole('heading', { name: 'Edit goal' })).toBeVisible()
    expect(screen.getByLabelText('Goal')).toHaveValue('Save')
  })

  it('goes back in time and changes the period', async () => {
    const earlier = { ...week, from: '2019-12-30', to: '2020-01-05', earlier: false, later: true, goals: [], advice: null, notes: [] }
    const calls = await openReview({ 'GET /api/review?period=week&at=2020-01-05': { body: earlier } })
    await user.click(screen.getByRole('button', { name: 'Previous week' }))
    expect(await screen.findByText('Nothing to compare yet')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Previous week' })).toHaveAttribute('aria-disabled', 'true')
    await user.click(screen.getByRole('button', { name: 'Year' }))
    await waitFor(() => expect(calls.some((c) => c.route === 'GET /api/review?period=year')).toBe(true))
  })

  it('shows each period in its own way', async () => {
    const steps = [['a', '2020-01-04'], ['b', '2020-01-04'], ['b', '2020-01-05'], ['a', '2020-01-06'], ['b', '2020-01-06'], ['gone', '2020-01-06']].map(([goalId, date], i) => ({ goalId, date, ...(i === 0 && { did: ['Open the account', 'Look around'] }) }))
    const at = (from: string, to: string) => ({ body: { ...week, from, to, advice: null, notes: [] } })
    const calls = await openReview({
      'GET /api/steps?month=2020': { body: { steps, earlier: false } }, 'GET /api/steps?month=2020-01': { body: { steps, earlier: false } },
      'GET /api/review?period=quarter': at('2020-01-01', '2020-03-31'), 'GET /api/review?period=year': at('2020-01-01', '2020-12-31'), 'GET /api/review?period=month&at=2020-01-01': at('2020-01-01', '2020-01-31'),
    })
    // A week names everything on its days.
    const days = (await screen.findByRole('heading', { name: 'Day by day' })).closest('section')!
    await waitFor(() => expect(days).toHaveTextContent('2 steps'))
    expect(within(days).getByRole('heading', { name: 'Monday 6 Jan' }).closest('li')).toHaveTextContent('SaveRead')
    // A quarter counts them for each goal and week.
    await user.click(screen.getByRole('button', { name: 'Quarter' }))
    expect(await screen.findByRole('button', { name: /30 Dec 2019 to 5 Jan 2020: 2 days$/ })).toHaveTextContent('2')
    // A year shows all days, in the colors of all goals.
    await user.click(screen.getByRole('button', { name: 'Year' }))
    const year = within(await screen.findByRole('region', { name: 'The days of 2020' }))
    expect(await year.findByText(/^3 days with a step/)).toBeVisible()
    await user.click(year.getByRole('button', { name: '4 January: Save, Read' }))
    expect(year.getByRole('status')).toHaveTextContent('4 January, 2 goalsSaveOpen the account, Look aroundRead')
    // One goal alone leaves only its own days.
    await user.click(year.getByRole('button', { name: /^Save/ }))
    expect(year.queryByRole('button', { name: /^5 January/ })).toBeNull()
    expect(year.getByRole('button', { name: '6 January: Save' })).toBeVisible()
    // A month opens from its name.
    await user.click(year.getByRole('button', { name: 'Open January 2020' }))
    await waitFor(() => expect(calls.some((c) => c.route === 'GET /api/review?period=month&at=2020-01-01')).toBe(true))
  })

  it('shows the steps of both years in the week around New Year', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 1, 12) })
    try {
      const one = (goalId: string, date: string) => ({ body: { steps: [{ goalId, date }], earlier: false } })
      await openReview({ 'GET /api/review?period=week': { body: { ...week, from: '2026-12-28', to: '2027-01-03' } }, 'GET /api/steps?month=2026-12': one('a', '2026-12-31'), 'GET /api/steps?month=2027-01': one('b', '2027-01-01') })
      const days = screen.getByRole('heading', { name: 'Day by day' }).closest('section')!
      await waitFor(() => expect(days).toHaveTextContent('2 steps'))
      expect(within(days).getByRole('heading', { name: 'Friday 1 Jan' }).closest('li')).toHaveTextContent('Read')
    } finally {
      vi.useRealTimers()
    }
  })

  it('stays where someone went while a goal was being saved', async () => {
    let finish: () => void = () => {}
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: goals } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Goals' }))
    await user.click(screen.getByRole('button', { name: 'Add a goal' }))
    await user.click(await screen.findByRole('button', { name: 'Write my own goal' }))
    await user.type(screen.getByLabelText('What do you want?'), 'Run')
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => (init.method === 'GET' ? Promise.resolve(new Response(JSON.stringify(url === '/api/streak' ? { weeks: 0, kept: false, toGo: 1, past: [] } : goals)))
      : init.method === 'POST' ? new Promise((resolve) => { finish = () => resolve(new Response(JSON.stringify(goals[0]), { status: 201 })) }) : Promise.resolve(new Response(null, { status: 204 }))))
    await user.click(screen.getByRole('button', { name: 'Save goal' }))
    await user.click(screen.getByRole('button', { name: 'Goals' }))
    finish()
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(screen.getByRole('button', { name: 'Add a goal' })).toBeVisible()
  })

})

describe('calendar', () => {
  const goals = ['Run', 'Read', 'Cook', 'Save', 'Write'].map((title, i) => goal('abcde'[i]!, title, { steps: 9, photoVersion: i === 0 ? 7 : 0 }))
  const step = (goalId: string, date: string) => ({ goalId, date })
  const month = (name: string) => screen.findByRole('list', { name })
  const day = (list: HTMLElement, n: number) => within(list).getAllByRole('listitem')[n - 1]!

  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 5, 21) }) })
  afterEach(() => { vi.useRealTimers() })

  async function openBoard(routes: Parameters<typeof fakeServer>[0]) {
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: goals }, 'GET /api/review?period=month': { body: { from: '2027-01-01', to: '2027-01-31', earlier: true, later: false, goals: [], advice: null, notes: [] } }, ...routes })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Goals' }))
    await user.click(screen.getByRole('button', { name: 'Am I closer?' }))
    await user.click(screen.getByRole('button', { name: 'Month' }))
    return calls
  }

  it('fills each day with the photos of its finished goals', async () => {
    await openBoard({ 'GET /api/steps?month=2027-01': { body: {
      steps: [step('a', '2027-01-02'), ...['a', 'b', 'c', 'd', 'e'].map((id) => step(id, '2027-01-05')), step('gone', '2027-01-03')], earlier: false,
    } } })
    expect(await screen.findByText(/^6 steps/)).toBeVisible()
    const january = await month('January 2027')
    expect(within(january).getAllByRole('listitem')).toHaveLength(31)
    expect(day(january, 2)).toHaveTextContent('2 January: Run')
    expect(day(january, 2).querySelector('img')).toHaveAttribute('src', '/api/goals/a/photo?v=7')
    expect(day(january, 3)).toHaveTextContent(/^3$/)
    expect(day(january, 5)).toHaveTextContent('5 January: Run, Read, Cook, Save, Write')
    expect(day(january, 5).querySelectorAll('img')).toHaveLength(3)
    expect(day(january, 5)).toHaveTextContent(/\+2$/) // never fewer than there are
    expect(day(january, 5)).toHaveAttribute('aria-current', 'date')
    await user.click(within(day(january, 5)).getByRole('button'))
    expect(screen.getByRole('status')).toHaveTextContent('5 January, 5 goalsRunReadCookSaveWrite')
  })

  it('follows the review to an earlier month', async () => {
    await openBoard({
      'GET /api/steps?month=2027-01': { body: { steps: [], earlier: true } },
      'GET /api/steps?month=2026-12': { body: { steps: [step('b', '2026-12-31')], earlier: false } },
      'GET /api/review?period=month&at=2026-12-31': { body: { from: '2026-12-01', to: '2026-12-31', earlier: false, later: true, goals: [], advice: null, notes: [] } },
    })
    await screen.findByText('0 steps')
    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(await screen.findByText(/^1 step/)).toBeVisible()
    expect(day(await month('December 2026'), 31)).toHaveTextContent('31 December: Read')
    const previous = screen.getByRole('button', { name: 'Previous month' })
    expect(previous).toHaveAttribute('aria-disabled', 'true')
    expect(previous).toHaveFocus() // so a keyboard can go on from here
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(await month('January 2027')).toBeVisible()
  })

  it('says when a month cannot be loaded, and tries again', async () => {
    let works = false
    await openBoard({ 'GET /api/steps?month=2027-01': () => (works ? { body: { steps: [step('a', '2027-01-04')], earlier: false } } : { status: 500, body: { message: 'Something went wrong on our side. Try again.' } }) })
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong')
    works = true
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(/^1 step/)).toBeVisible()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows a step that was finished from a notification meanwhile', async () => {
    let steps: unknown[] = []
    await openBoard({ 'GET /api/steps?month=2027-01': () => ({ body: { steps, earlier: false } }) })
    await screen.findByText('0 steps')
    steps = [step('a', '2027-01-05')]
    document.dispatchEvent(new Event('visibilitychange'))
    expect(await screen.findByText(/^1 step/)).toBeVisible()
  })
})

describe('settings', () => {
  it('makes a restore link with the secret after the #', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Job')] }, 'POST /api/restore-link': { body: { restore: 'tok' } } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    await user.click(screen.getByRole('button', { name: 'Make a restore link' }))
    expect(await screen.findByLabelText('Your restore link')).toHaveValue(`${window.location.origin}/restore#tok`)
  })

  it('sends a test notification', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Job')] }, 'POST /api/push-test': {} })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    await user.click(await screen.findByRole('button', { name: 'Send a test notification' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Sent')
  })

  it('shows that turning on reminders takes a moment', async () => {
    vi.mocked(push.reminderState).mockResolvedValue('off')
    let finish: (state: push.ReminderState) => void = () => {}
    vi.spyOn(push, 'enableReminders').mockReturnValue(new Promise((resolve) => { finish = resolve }))
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Job')] } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Turn on reminders' }))
    expect(screen.getByRole('button', { name: 'Turning on…' })).toBeDisabled()
    finish('on')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Turning on…' })).toBeNull())
  })

  it('changes the time with one tap', async () => {
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Job')] }, 'PUT /api/preferences': {} })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    await user.click(screen.getByRole('button', { name: 'Morning, 07:00' }))
    expect(await screen.findByText('Your daily step comes at 07:00.')).toBeVisible()
    expect(calls).toContainEqual({ route: 'PUT /api/preferences', body: { remindAt: '07:00', boardLines: ['Small steps count.'] } })
  })

  it('signs out other phones and shows the new link', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Job')] }, 'POST /api/sign-out-others': { body: { restore: 'new' } } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    await user.click(screen.getByRole('button', { name: 'Sign out other phones' }))
    expect(await screen.findByLabelText('Your restore link')).toHaveValue(`${window.location.origin}/restore#new`)
    expect(screen.getByText(/^Other phones are signed out/)).toBeVisible()
  })

  it('asks before signing out, and forgets the board', async () => {
    let signedOut = false
    const off = vi.spyOn(push, 'disableReminders').mockResolvedValue()
    fakeServer({ 'GET /api/me': () => (signedOut ? { status: 401, body: {} } : me), 'GET /api/goals': { body: [goal('a', 'Job')] }, 'POST /api/sign-out': () => { signedOut = true; return {} } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    await user.click(screen.getByRole('button', { name: 'Sign out on this phone' }))
    expect(signedOut).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Yes, sign out' }))
    expect(await screen.findByLabelText(PASTE)).toBeVisible()
    expect(off).toHaveBeenCalled()
    expect(localStorage.getItem('dimmer-board-8')).toBeNull()
  })

  it('stays signed out when the old board arrives late', async () => {
    let answer: (() => void) | undefined
    let slow = false
    vi.spyOn(push, 'disableReminders').mockResolvedValue()
    fakeServer({ 'GET /api/me': me, 'POST /api/sign-out': {}, 'GET /api/goals': () => {
      const reply = { body: [goal('a', 'Job')] }
      return slow ? new Promise<typeof reply>((done) => { answer = () => done(reply) }) : reply
    } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    slow = true
    fireEvent(document, new Event('visibilitychange'))
    await waitFor(() => expect(answer).toBeDefined())
    await user.click(screen.getByRole('button', { name: 'Sign out on this phone' }))
    await user.click(screen.getByRole('button', { name: 'Yes, sign out' }))
    await screen.findByLabelText(PASTE)
    answer!()
    await new Promise((done) => setTimeout(done, 50))
    expect(screen.getByLabelText(PASTE)).toBeVisible()
    expect(localStorage.getItem('dimmer-board-8')).toBeNull()
  })

  it('keeps the account when deleting fails', async () => {
    vi.spyOn(push, 'disableReminders').mockResolvedValue()
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Job')] }, 'DELETE /api/me': { status: 500, body: { message: 'Something went wrong on our side. Try again.' } } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    await user.click(screen.getByRole('button', { name: 'Delete my account' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete everything' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side')
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeVisible()
  })
})

describe('privacy page', () => {
  const headings = () => screen.getAllByRole('listitem').map((point) => within(point).getByRole('heading').textContent)
  const say = (name: string, content: string) => { const tag = Object.assign(document.createElement('meta'), { name, content }); document.head.append(tag); return tag }

  it('opens without an account, and says only what is true on this computer', () => {
    window.history.replaceState(null, '', '/privacy')
    render(<App />)
    expect(headings()).toEqual(['What is saved', 'Who can see it', 'What goes through others', 'Take it along, or delete it']) // nobody to ask was filled in
    expect(document.body).not.toHaveTextContent(/hosting|backups|Anthropic/)
  })

  it('speaks of AI, hosting and backups where they are, and shows where to ask', () => {
    window.history.replaceState(null, '', '/privacy')
    const tags = [say('contact', 'mailto:hello@dimmer.example'), say('ai', 'on'), say('count', 'an-id')]
    vi.stubGlobal('location', { ...window.location, hostname: 'dimmer.example', pathname: '/privacy' })
    render(<App />)
    vi.unstubAllGlobals()
    tags.forEach((tag) => tag.remove())
    expect(document.body).toHaveTextContent(/Anthropic.*hosting companies.*backups within 30 days/)
    expect(document.body).toHaveTextContent('Never your goals or what you write')
    expect(document.body).not.toHaveTextContent('no trackers')
    expect(screen.getByRole('link', { name: 'hello@dimmer.example' })).toHaveAttribute('href', 'mailto:hello@dimmer.example')
  })
})

describe('the weekly message', () => {
  it('opens the look back, with today behind it', async () => {
    window.history.replaceState(null, '', '/#review')
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Job')] } })
    render(<App />)
    expect(await screen.findByRole('button', { name: 'Am I closer?', pressed: true })).toBeVisible()
    await back()
    expect(await screen.findByRole('list', { name: 'To do today' })).toBeVisible()
  })
})

describe('without a connection', () => {
  const online = { 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Job', { doneToday: true, steps: 3 })] } }

  it('shows the board from the last visit and says so', async () => {
    fakeServer(online)
    const first = render(<App />)
    await screen.findByText(/, 3 steps so far$/)
    first.unmount()
    fakeServer({})
    render(<App />)
    expect(await screen.findByText(/No connection/)).toBeVisible()
    expect(screen.getByText(/, 3 steps so far$/)).toBeVisible()
    fakeServer(online)
    window.dispatchEvent(new Event('online'))
    await waitFor(() => expect(screen.queryByText(/No connection/)).toBeNull())
  })

  it("does not carry yesterday's Done into today", async () => {
    localStorage.setItem('dimmer-board-8', JSON.stringify({ date: '2020-01-01', me: me.body, todos: [], goals: [goal('a', 'Job', { doneToday: true })] }))
    fakeServer({})
    render(<App />)
    expect(await screen.findByText('Job medium')).toBeVisible()
  })

  it('notices by itself that the server is back', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
    try {
      localStorage.setItem('dimmer-board-8', JSON.stringify({ date: '2020-01-01', me: me.body, todos: [], goals: [goal('a', 'Job')] }))
      fakeServer({})
      render(<App />)
      await screen.findByText(/No connection/)
      fakeServer(online)
      vi.advanceTimersByTime(10_000)
      await screen.findByText(/, 3 steps so far$/)
      expect(screen.queryByText(/No connection/)).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('waits for the server before Done can be tapped', async () => {
    localStorage.setItem('dimmer-board-8', JSON.stringify({ date: new Date().toDateString(), me: me.body, todos: [], goals: [goal('a', 'Job')] }))
    vi.stubGlobal('fetch', () => new Promise(() => {}))
    render(<App />)
    expect(await screen.findByText('Job medium')).toBeVisible()
    expect(tick('Job')).toBeDisabled()
  })

  it('starts a new day when the app stayed open overnight', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 5, 21) })
    try {
      const week = ['2027-01-05', '2027-01-06'].map((date) => ({ date, done: false }))
      fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Job', { doneToday: true, steps: 3, week })] } })
      render(<App />)
      await screen.findByText(/, 3 steps so far$/)
      vi.setSystemTime(new Date(2027, 0, 6, 8))
      fakeServer({})
      document.dispatchEvent(new Event('visibilitychange'))
      await screen.findByText(/No connection/)
      expect(screen.getByText('Job medium')).toBeVisible()
    } finally {
      vi.useRealTimers()
    }
  })

  it("says that last week's plan is over, instead of telling to rest", async () => {
    localStorage.setItem('dimmer-board-8', JSON.stringify({ date: '2020-01-05', me: me.body, todos: [], goals: [goal('a', 'Job', { week: [{ date: '2020-01-05', done: true }] })] }))
    fakeServer({})
    render(<App />)
    expect(await screen.findByText(/Your plan for this week/)).toHaveTextContent('comes when you are online.')
  })

  it('starts a new day at midnight while the app is open', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: new Date(2027, 0, 5, 23, 59, 30), shouldAdvanceTime: true })
    try {
      let done = true
      fakeServer({ 'GET /api/me': me, 'GET /api/goals': () => ({ body: [goal('a', 'Job', { doneToday: done, steps: 3 })] }) })
      render(<App />)
      await screen.findByText(/, 3 steps so far$/)
      expect(screen.getByRole('heading', { name: 'Tuesday' })).toBeVisible()
      done = false
      await user.click(energy('Low'))
      await vi.advanceTimersByTimeAsync(40_000)
      expect(await screen.findByRole('heading', { name: 'Wednesday' })).toBeVisible()
      expect(energy('Medium')).toHaveAttribute('aria-pressed', 'true') // a low day ends too
      expect(screen.getByText('Job medium')).toBeVisible()
    } finally {
      vi.useRealTimers()
    }
  })

  it('lets a slow answer finish before trying again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
    try {
      localStorage.setItem('dimmer-board-8', JSON.stringify({ date: '2020-01-01', me: me.body, todos: [], goals: [goal('a', 'Job')] }))
      fakeServer({})
      render(<App />)
      await screen.findByText(/No connection/)
      let tries = 0
      vi.stubGlobal('fetch', () => { tries++; return new Promise(() => {}) })
      await vi.advanceTimersByTimeAsync(60_000)
      expect(tries).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('never saves an offline board as if it were new', async () => {
    fakeServer(online)
    render(<App />)
    await screen.findByText(/, 3 steps so far$/)
    await waitFor(() => expect(localStorage.getItem('dimmer-board-8')).not.toBeNull()) // the online one was saved
    localStorage.setItem('dimmer-board-8', 'untouched')
    fakeServer({})
    window.dispatchEvent(new Event('online'))
    await screen.findByText(/No connection/)
    expect(localStorage.getItem('dimmer-board-8')).toBe('untouched')
  })

  it('forgets the board once this phone is signed out', async () => {
    localStorage.setItem('dimmer-board-8', JSON.stringify({ date: '2020-01-01', me: me.body, todos: [], goals: [goal('a', 'Job')] }))
    fakeServer({ 'GET /api/me': { status: 401, body: {} } })
    render(<App />)
    expect(await screen.findByLabelText(PASTE)).toBeVisible()
    expect(localStorage.getItem('dimmer-board-8')).toBeNull()
  })

  it('ignores a damaged saved board', async () => {
    localStorage.setItem('dimmer-board-8', '{"goals":')
    fakeServer({})
    render(<App />)
    expect(await screen.findByRole('alert')).toHaveTextContent("Dimmer can't be reached")
  })
})

describe('installing', () => {
  it('opens a board from a pasted restore link', async () => {
    let restored = false
    const calls = fakeServer({
      'GET /api/me': () => (restored ? me : { status: 401, body: {} }),
      'GET /api/goals': { body: [goal('a', 'Job')] },
      'POST /api/restore': () => { restored = true; return {} },
    })
    render(<App />)
    await user.type(await screen.findByLabelText(PASTE), 'https://dimmer.test/restore#secret')
    await user.click(screen.getByRole('button', { name: 'Open my board' }))
    expect(await screen.findByText('Job medium')).toBeVisible()
    expect(calls.find((c) => c.route === 'POST /api/restore')!.body).toEqual({ restore: 'secret' })
  })

  it('finds the restore link inside a longer message', async () => {
    const calls = fakeServer({ 'GET /api/me': { status: 401, body: {} }, 'POST /api/restore': {} })
    render(<App />)
    await user.type(await screen.findByLabelText(PASTE), 'Here: https://dimmer.test/restore#se-cr_et see you!')
    await user.click(screen.getByRole('button', { name: 'Open my board' }))
    await waitFor(() => expect(calls.find((c) => c.route === 'POST /api/restore')?.body).toEqual({ restore: 'se-cr_et' }))
  })

  it('closes the offer even when storage is full', async () => {
    vi.mocked(install.useInstall).mockReturnValue('ready')
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Job')] } })
    render(<App />)
    const button = await screen.findByRole('button', { name: 'Not now' })
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
    await user.click(button)
    full.mockRestore()
    expect(screen.queryByRole('button', { name: 'Not now' })).toBeNull()
  })

  it('installs from the board, or not now', async () => {
    vi.mocked(install.useInstall).mockReturnValue('ready')
    const ask = vi.spyOn(install, 'askToInstall').mockResolvedValue()
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Job')] } })
    const first = render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Install Dimmer' }))
    expect(ask).toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('button', { name: 'Install Dimmer' })).toBeNull()
    first.unmount()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    expect(await screen.findByRole('button', { name: 'Install Dimmer' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Today' }))
    expect(screen.queryByRole('button', { name: 'Install Dimmer' })).toBeNull()
  })

  it('tells iPhone users to install before joining', async () => {
    vi.mocked(install.useInstall).mockReturnValue('iphone')
    fakeServer({ 'GET /api/me': { status: 401, body: {} } })
    render(<App />)
    expect(await screen.findByText(/Add to Home Screen/)).toBeVisible()
  })
})
