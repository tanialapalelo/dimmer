import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { App } from './App'
import * as install from './lib/install'
import * as photo from './lib/photo'
import * as push from './lib/push'
import { fakeServer, goal } from './test/server'

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
const me = { body: { timezone: zone, pushKey: 'key' } }
const user = userEvent.setup()

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  localStorage.clear()
  vi.spyOn(install, 'useInstall').mockReturnValue('installed')
  vi.spyOn(push, 'reminderState').mockResolvedValue('on')
  vi.spyOn(push, 'refreshReminders').mockResolvedValue()
  vi.spyOn(photo, 'shrinkPhoto').mockResolvedValue(new Blob(['jpeg'], { type: 'image/jpeg' }))
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }))
})

const tick = (title: string) => screen.getByRole('button', { name: `Done: ${title}` })

async function fillGoal() {
  await user.type(await screen.findByLabelText('Goal'), 'Run a race')
  await user.type(screen.getByLabelText('Why it matters'), 'Health')
  await user.type(screen.getByLabelText('Low'), 'Walk')
  await user.type(screen.getByLabelText('Medium'), 'Run 3 km')
  await user.type(screen.getByLabelText('Full'), 'Run 6 km')
  await user.click(screen.getByRole('button', { name: 'Tuesday' }))
}

describe('joining', () => {
  it('joins with an invite code and sends the time zone', async () => {
    let joined = false
    const calls = fakeServer({
      'GET /api/me': () => (joined ? me : { status: 401, body: { message: 'x' } }),
      'GET /api/goals': { body: [] },
      'POST /api/join': () => { joined = true; return { body: { restore: 'x' } } },
    })
    render(<App />)
    await user.type(await screen.findByLabelText('Invite code or restore link'), 'our-invite-code')
    await user.click(screen.getByRole('button', { name: 'Join' }))
    expect(await screen.findByRole('heading', { name: 'Your first goal' })).toBeVisible()
    expect(calls.find((c) => c.route === 'POST /api/join')!.body).toEqual({ code: 'our-invite-code', timezone: zone })
  })

  it('shows why a code was refused', async () => {
    fakeServer({ 'GET /api/me': { status: 401, body: {} }, 'POST /api/join': { status: 403, body: { message: "That invite code isn't right." } } })
    render(<App />)
    await user.type(await screen.findByLabelText('Invite code or restore link'), 'nope')
    await user.click(screen.getByRole('button', { name: 'Join' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("That invite code isn't right.")
  })

  it('offers to try again when the server cannot be reached', async () => {
    fakeServer({})
    render(<App />)
    expect(await screen.findByRole('alert')).toHaveTextContent("Dimmer can't be reached")
    expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible()
  })

  it('follows the phone to a new time zone', async () => {
    const calls = fakeServer({ 'GET /api/me': { body: { timezone: 'Pacific/Apia', pushKey: 'key' } }, 'PUT /api/timezone': {}, 'GET /api/goals': { body: [goal('a', 'Job')] } })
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

describe('goal form', () => {
  it('saves a goal with three steps, days, time and photo', async () => {
    let list: unknown[] = []
    const calls = fakeServer({
      'GET /api/me': me, 'GET /api/goals': () => ({ body: list }),
      'POST /api/goals': () => { list = [goal('a', 'Run a race')]; return { status: 201, body: goal('a', 'Run a race') } },
      'PUT /api/goals/a/photo': {},
    })
    render(<App />)
    await fillGoal()
    await user.upload(screen.getByLabelText('Photo'), new File(['x'], 'me.jpg', { type: 'image/jpeg' }))
    await user.click(screen.getByRole('button', { name: 'Save goal' }))
    await screen.findByText('Run a race medium')
    expect(calls.find((c) => c.route === 'POST /api/goals')!.body).toEqual({
      title: 'Run a race', why: 'Health', stepLow: 'Walk', stepMedium: 'Run 3 km', stepFull: 'Run 6 km', days: [2], remindAt: '19:30',
    })
    expect(calls.some((c) => c.route === 'PUT /api/goals/a/photo')).toBe(true)
  })

  it('names the empty field instead of saving', async () => {
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [] } })
    render(<App />)
    await fillGoal()
    await user.clear(screen.getByLabelText('Low'))
    await user.click(screen.getByRole('button', { name: 'Save goal' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Add a low energy step.')
    expect(screen.getByLabelText('Low')).toHaveFocus()
    await user.type(screen.getByLabelText('Low'), 'Walk')
    await user.click(screen.getByRole('button', { name: 'Tuesday' }))
    await user.click(screen.getByRole('button', { name: 'Save goal' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Pick at least one day.')
    expect(calls.some((c) => c.route.startsWith('POST'))).toBe(false)
  })

  it('keeps the typed goal when the photo cannot be read', async () => {
    vi.mocked(photo.shrinkPhoto).mockRejectedValue(new Error('bad'))
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [] } })
    render(<App />)
    await fillGoal()
    await user.upload(screen.getByLabelText('Photo'), new File(['x'], 'me.heic', { type: 'image/heic' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("That photo couldn't be opened. Try a JPEG or PNG.")
    expect(screen.getByLabelText('Goal')).toHaveValue('Run a race')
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
      'POST /api/goals': { status: 201, body: goal('a', 'Run') }, 'PUT /api/goals/a': { body: goal('a', 'Run') },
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
})

describe('today', () => {
  const weekday = new Date().getDay() || 7
  const free = [(weekday % 7) + 1]

  it('switches the step with the energy level, then saves and undoes it', async () => {
    let steps = 4
    const list = () => ({ body: [goal('a', 'Job', { steps, doneToday: steps === 5 })] })
    const calls = fakeServer({
      'GET /api/me': me, 'GET /api/goals': list,
      'POST /api/goals/a/done': () => { steps = 5; return {} }, 'DELETE /api/goals/a/done': () => { steps = 4; return {} },
    })
    render(<App />)
    expect(await screen.findByText('Job medium')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Low energy' }))
    expect(screen.getByText('Job low')).toBeVisible()
    expect(screen.getByText(/, low energy$/)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Medium energy' })).toHaveAttribute('aria-pressed', 'false')
    await user.click(tick('Job'))
    expect(await screen.findByText('Done, 5 steps so far')).toBeVisible()
    expect(tick('Job')).toHaveAttribute('aria-pressed', 'true')
    expect(calls).toContainEqual({ route: 'POST /api/goals/a/done', body: { level: 'low' } })
    await user.click(tick('Job'))
    await waitFor(() => expect(tick('Job')).toHaveAttribute('aria-pressed', 'false'))
    expect(screen.getByText('Job low')).toBeVisible()
  })

  it('shows every goal planned for today, also past the third', async () => {
    const calls = fakeServer({
      'GET /api/me': me, 'POST /api/goals/D/done': {},
      'GET /api/goals': { body: [...['A', 'B', 'C', 'D'].map((t) => goal(t, t)), goal('E', 'E', { days: free })] },
    })
    render(<App />)
    await screen.findByText('A medium')
    const wall = screen.getByRole('list', { name: 'Planned today' })
    expect(within(wall).getAllByRole('heading').map((h) => h.textContent)).toEqual(['A medium', 'B medium', 'C medium', 'D medium'])
    await user.click(tick('D'))
    expect(calls).toContainEqual({ route: 'POST /api/goals/D/done', body: { level: 'medium' } })
  })

  it('keeps goals for other days within reach', async () => {
    const calls = fakeServer({ 'GET /api/me': me, 'POST /api/goals/b/done': {}, 'GET /api/goals': { body: [goal('a', 'A'), goal('b', 'B', { days: free })] } })
    render(<App />)
    const more = await screen.findByRole('button', { name: '1 more goal, not planned today' })
    expect(screen.queryByText('B medium')).toBeNull()
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView')
    await user.click(more)
    expect(scroll.mock.contexts).toEqual([screen.getByRole('list', { name: 'Not planned today' })])
    await user.click(tick('B'))
    expect(calls).toContainEqual({ route: 'POST /api/goals/b/done', body: { level: 'medium' } })
  })

  it('offers all goals on a free day', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A', { days: free }), goal('b', 'B', { days: free })] } })
    render(<App />)
    expect(await screen.findByText('Nothing planned today. If you feel like it:')).toBeVisible()
    expect(screen.getByText('A medium')).toBeVisible()
    expect(screen.getByText('B medium')).toBeVisible()
  })

  it('says next to the goal that saving failed', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A'), goal('b', 'B')] } })
    render(<App />)
    await screen.findByText('B medium')
    await user.click(tick('B'))
    const item = screen.getByText('B medium').closest('li')!
    expect(await within(item).findByRole('alert')).toHaveTextContent('Check your connection')
    expect(tick('B')).toHaveAttribute('aria-pressed', 'false')
  })

  it('colors the photo at once and keeps it while the answer is on its way', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A'), goal('b', 'B')] } })
    render(<App />)
    await screen.findByText('A medium')
    let finish: () => void = () => {}
    const list = [goal('a', 'A', { doneToday: true }), goal('b', 'B', { doneToday: true })]
    vi.stubGlobal('fetch', (path: string, init: RequestInit) => {
      if (init.method !== 'POST') return Promise.resolve(new Response(JSON.stringify(list)))
      return path.includes('/a/') ? new Promise((resolve) => { finish = () => resolve(new Response(null, { status: 204 })) }) : Promise.resolve(new Response(null, { status: 204 }))
    })
    await user.click(tick('A'))
    expect(tick('A')).toHaveAttribute('aria-pressed', 'true')
    await user.click(tick('B')) // its answer already says that A is done too
    await waitFor(() => expect(tick('B')).toHaveAttribute('aria-disabled', 'false'))
    expect(tick('A')).toHaveAttribute('aria-pressed', 'true')
    expect(tick('A')).toHaveAttribute('aria-disabled', 'true')
    finish()
    await waitFor(() => expect(tick('A')).toHaveAttribute('aria-disabled', 'false'))
    expect(tick('A')).toHaveAttribute('aria-pressed', 'true')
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
    expect(await screen.findByText('Done, 1 step so far')).toBeVisible()
    finish()
    expect(await screen.findByText('Done, 5 steps so far')).toBeVisible()
  })

  it('keeps a saved step when only loading the goals fails', async () => {
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A')] } })
    render(<App />)
    await screen.findByText('A medium')
    vi.stubGlobal('fetch', (_: string, init: RequestInit) => (init.method === 'POST' ? Promise.resolve(new Response(null, { status: 204 })) : Promise.reject(new TypeError('offline'))))
    await user.click(tick('A'))
    expect(await screen.findByText(/No connection/)).toBeVisible()
    expect(tick('A')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(calls).toHaveLength(2)
  })

  it('never lets a slow older answer undo a newer one', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'A'), goal('b', 'B')] } })
    render(<App />)
    await screen.findByText('A medium')
    const answers: ((goals: unknown) => void)[] = []
    vi.stubGlobal('fetch', (_: string, init: RequestInit) => (init.method === 'POST'
      ? Promise.resolve(new Response(null, { status: 204 }))
      : new Promise((resolve) => { answers.push((goals) => resolve(new Response(JSON.stringify(goals)))) })))
    await user.click(tick('A'))
    await user.click(tick('B'))
    await waitFor(() => expect(answers).toHaveLength(2))
    answers[1]!([goal('a', 'A', { doneToday: true }), goal('b', 'B', { doneToday: true })])
    await waitFor(() => expect(tick('B')).toHaveAttribute('aria-pressed', 'true'))
    answers[0]!([goal('a', 'A', { doneToday: true }), goal('b', 'B')])
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(tick('A')).toHaveAttribute('aria-pressed', 'true')
    expect(tick('B')).toHaveAttribute('aria-pressed', 'true')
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

describe('board', () => {
  async function openBoard(count: number, routes = {}) {
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: ['A', 'B', 'C', 'D'].slice(0, count).map((t, i) => goal(t, t, { steps: i, photoVersion: i })) }, ...routes })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Board' }))
    return calls
  }

  it('shows every goal with its reason, and which ones send no reminders', async () => {
    await openBoard(4)
    const names = (list: string) => within(screen.getByRole('list', { name: list })).getAllByRole('listitem').map((li) => li.textContent)
    expect(names('With reminders')).toEqual(['AAwhy A0 steps', 'Bwhy B1 step', 'Cwhy C2 steps'])
    expect(names('Without reminders')).toEqual(['Dwhy D3 steps'])
  })

  it('moves a goal down by sending the whole order', async () => {
    const calls = await openBoard(3, { 'PUT /api/goals/order': {} })
    await user.click(screen.getByRole('button', { name: 'Edit goals' }))
    const row = screen.getAllByRole('listitem')[0]!
    expect(within(row).getByRole('button', { name: 'Move A up' })).toBeDisabled()
    await user.click(within(row).getByRole('button', { name: 'Move A down' }))
    expect(calls).toContainEqual({ route: 'PUT /api/goals/order', body: { ids: ['B', 'A', 'C'] } })
  })

  it('asks before deleting a goal', async () => {
    const calls = await openBoard(2, { 'DELETE /api/goals/A': {} })
    await user.click(screen.getByRole('button', { name: 'Edit goals' }))
    await user.click(screen.getByRole('button', { name: 'Edit A' }))
    await user.click(screen.getByRole('button', { name: 'Delete goal' }))
    expect(calls.some((c) => c.route.startsWith('DELETE'))).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Delete A and its 0 steps' }))
    await waitFor(() => expect(calls.some((c) => c.route === 'DELETE /api/goals/A')).toBe(true))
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
    const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: goals }, ...routes })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Board' }))
    return calls
  }

  it('fills each day with the photos of its finished goals', async () => {
    await openBoard({ 'GET /api/steps?month=2027-01': { body: {
      steps: [step('a', '2027-01-02'), ...['a', 'b', 'c', 'd', 'e'].map((id) => step(id, '2027-01-05')), step('gone', '2027-01-03')], earlier: false,
    } } })
    expect(await screen.findByText('6 steps')).toBeVisible()
    const january = await month('January 2027')
    expect(within(january).getAllByRole('listitem')).toHaveLength(31)
    expect(day(january, 2)).toHaveTextContent('2 January: Run')
    expect(day(january, 2).querySelector('img')).toHaveAttribute('src', '/api/goals/a/photo?v=7')
    expect(day(january, 3)).toHaveTextContent(/^3$/)
    expect(day(january, 5)).toHaveTextContent('5 January: Run, Read, Cook, Save, Write')
    expect(day(january, 5).querySelectorAll('img, .letter')).toHaveLength(4)
    expect(day(january, 5)).toHaveAttribute('aria-current', 'date')
    expect(screen.getByRole('button', { name: 'Previous month' })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('button', { name: 'Next month' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('goes back to earlier months and forward again', async () => {
    await openBoard({
      'GET /api/steps?month=2027-01': { body: { steps: [], earlier: true } },
      'GET /api/steps?month=2026-12': { body: { steps: [step('b', '2026-12-31')], earlier: false } },
    })
    await screen.findByText('0 steps')
    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(await screen.findByText('1 step')).toBeVisible()
    expect(day(await month('December 2026'), 31)).toHaveTextContent('31 December: Read')
    const previous = screen.getByRole('button', { name: 'Previous month' })
    expect(previous).toHaveAttribute('aria-disabled', 'true')
    expect(previous).toHaveFocus() // so a keyboard can go on from here
    await user.click(previous)
    expect(await month('December 2026')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(await month('January 2027')).toBeVisible()
  })

  it('says when a month cannot be loaded, and tries again', async () => {
    let works = false
    await openBoard({ 'GET /api/steps?month=2027-01': () => (works ? { body: { steps: [step('a', '2027-01-04')], earlier: false } } : { status: 500, body: { message: 'Something went wrong on our side. Try again.' } }) })
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong')
    works = true
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('1 step')).toBeVisible()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows a step that was finished from a notification meanwhile', async () => {
    let steps: unknown[] = []
    await openBoard({ 'GET /api/steps?month=2027-01': () => ({ body: { steps, earlier: false } }) })
    await screen.findByText('0 steps')
    steps = [step('a', '2027-01-05')]
    document.dispatchEvent(new Event('visibilitychange'))
    expect(await screen.findByText('1 step')).toBeVisible()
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

  it('signs out other phones and shows the new link', async () => {
    fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Job')] }, 'POST /api/sign-out-others': { body: { restore: 'new' } } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Settings' }))
    await user.click(screen.getByRole('button', { name: 'Sign out other phones' }))
    expect(await screen.findByLabelText('Your restore link')).toHaveValue(`${window.location.origin}/restore#new`)
    expect(screen.getByRole('status')).toHaveTextContent('Other phones are signed out')
  })
})

describe('without a connection', () => {
  const online = { 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Job', { doneToday: true, steps: 3 })] } }

  it('shows the board from the last visit and says so', async () => {
    fakeServer(online)
    const first = render(<App />)
    await screen.findByText('Done, 3 steps so far')
    first.unmount()
    fakeServer({})
    render(<App />)
    expect(await screen.findByText(/No connection/)).toBeVisible()
    expect(screen.getByText('Done, 3 steps so far')).toBeVisible()
    fakeServer(online)
    window.dispatchEvent(new Event('online'))
    await waitFor(() => expect(screen.queryByText(/No connection/)).toBeNull())
  })

  it("does not carry yesterday's Done into today", async () => {
    localStorage.setItem('dimmer-board-1', JSON.stringify({ date: '2020-01-01', me: me.body, goals: [goal('a', 'Job', { doneToday: true })] }))
    fakeServer({})
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Job medium' })).toBeVisible()
  })

  it('notices by itself that the server is back', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
    try {
      localStorage.setItem('dimmer-board-1', JSON.stringify({ date: '2020-01-01', me: me.body, goals: [goal('a', 'Job')] }))
      fakeServer({})
      render(<App />)
      await screen.findByText(/No connection/)
      fakeServer(online)
      vi.advanceTimersByTime(10_000)
      await screen.findByText('Done, 3 steps so far')
      expect(screen.queryByText(/No connection/)).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('waits for the server before Done can be tapped', async () => {
    localStorage.setItem('dimmer-board-1', JSON.stringify({ date: new Date().toDateString(), me: me.body, goals: [goal('a', 'Job')] }))
    vi.stubGlobal('fetch', () => new Promise(() => {}))
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Job medium' })).toBeVisible()
    expect(tick('Job')).toBeDisabled()
  })

  it('starts a new day when the app stayed open overnight', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 5, 21) })
    try {
      fakeServer(online)
      render(<App />)
      await screen.findByText('Done, 3 steps so far')
      vi.setSystemTime(new Date(2027, 0, 6, 8))
      fakeServer({})
      document.dispatchEvent(new Event('visibilitychange'))
      await screen.findByText(/No connection/)
      expect(screen.getByRole('heading', { name: 'Job medium' })).toBeVisible()
    } finally {
      vi.useRealTimers()
    }
  })

  it('starts a new day at midnight while the app is open', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: new Date(2027, 0, 5, 23, 59, 30), shouldAdvanceTime: true })
    try {
      let done = true
      fakeServer({ 'GET /api/me': me, 'GET /api/goals': () => ({ body: [goal('a', 'Job', { doneToday: done, steps: 3 })] }) })
      render(<App />)
      await screen.findByText('Done, 3 steps so far')
      expect(screen.getByRole('heading', { name: 'Tuesday' })).toBeVisible()
      done = false
      await vi.advanceTimersByTimeAsync(40_000)
      expect(await screen.findByRole('heading', { name: 'Job medium' })).toBeVisible()
      expect(screen.getByRole('heading', { name: 'Wednesday' })).toBeVisible()
    } finally {
      vi.useRealTimers()
    }
  })

  it('lets a slow answer finish before trying again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
    try {
      localStorage.setItem('dimmer-board-1', JSON.stringify({ date: '2020-01-01', me: me.body, goals: [goal('a', 'Job')] }))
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
    await screen.findByText('Done, 3 steps so far')
    localStorage.setItem('dimmer-board-1', 'untouched')
    fakeServer({})
    window.dispatchEvent(new Event('online'))
    await screen.findByText(/No connection/)
    expect(localStorage.getItem('dimmer-board-1')).toBe('untouched')
  })

  it('forgets the board once this phone is signed out', async () => {
    localStorage.setItem('dimmer-board-1', JSON.stringify({ date: '2020-01-01', me: me.body, goals: [goal('a', 'Job')] }))
    fakeServer({ 'GET /api/me': { status: 401, body: {} } })
    render(<App />)
    expect(await screen.findByLabelText('Invite code or restore link')).toBeVisible()
    expect(localStorage.getItem('dimmer-board-1')).toBeNull()
  })

  it('ignores a damaged saved board', async () => {
    localStorage.setItem('dimmer-board-1', '{"goals":')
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
    await user.type(await screen.findByLabelText('Invite code or restore link'), 'https://dimmer.test/restore#secret')
    await user.click(screen.getByRole('button', { name: 'Join' }))
    expect(await screen.findByRole('heading', { name: 'Job medium' })).toBeVisible()
    expect(calls.find((c) => c.route === 'POST /api/restore')!.body).toEqual({ restore: 'secret' })
  })

  it('finds the restore link inside a longer message', async () => {
    const calls = fakeServer({ 'GET /api/me': { status: 401, body: {} }, 'POST /api/restore': {} })
    render(<App />)
    await user.type(await screen.findByLabelText('Invite code or restore link'), 'Here: https://dimmer.test/restore#se-cr_et see you!')
    await user.click(screen.getByRole('button', { name: 'Join' }))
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
