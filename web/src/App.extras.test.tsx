import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { App } from './App'
import * as install from './lib/install'
import { dateOf } from './lib/month'
import * as push from './lib/push'
import { setEnergy } from './lib/energy'
import { clock, dropTimer } from './lib/timer'
import { setLanguage } from './lib/words'
import { fakeServer, goal, piece } from './test/server'

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
const me = (more = {}) => ({ body: { timezone: zone, pushKey: 'key', remindAt: '19:30', boardLines: [], ai: false, language: 'en', breakUntil: '', calendar: false, ...more } })
const today = () => dateOf(new Date())
let user = userEvent.setup()

beforeEach(() => {
  window.history.replaceState(null, '', '/#today')
  localStorage.clear()
  dropTimer()
  setLanguage('en')
  user = userEvent.setup()
  vi.spyOn(install, 'useInstall').mockReturnValue('installed')
  vi.spyOn(push, 'reminderState').mockResolvedValue('on')
  vi.spyOn(push, 'refreshReminders').mockResolvedValue()
})
afterEach(() => vi.useRealTimers())

describe('the front page', () => {
  it('shows what Dimmer is, and lets a visitor try a day without saving anything', async () => {
    const calls = fakeServer({ 'GET /api/me': { status: 401, body: {} } })
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/^Your 20\d\d vision board, one small step a day$/)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    const day = within(screen.getByRole('list', { name: 'An example of a day' }))
    const step = day.getByRole('checkbox', { name: 'Walk for 10 minutes, Run 5 km' })
    await user.click(step)
    expect(step).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Medium' }))
    expect(day.getByRole('checkbox', { name: 'Run 3 km, slowly, Run 5 km' })).toBeChecked()
    expect(calls.map((c) => c.route)).toEqual(['GET /api/me'])
    expect(localStorage.getItem('dimmer-energy')).toBeNull()
  })

  it('speaks Indonesian too', async () => {
    fakeServer({ 'GET /api/me': { status: 401, body: {} } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Bahasa Indonesia' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('satu langkah kecil setiap hari')
  })
})

describe('the timer', () => {
  const start = async (name = '5 minutes') => {
    await user.click(await screen.findByRole('button', { name: 'Timer: A' }))
    await user.click(screen.getByRole('button', { name }))
  }

  it('counts down, asks at the end and saves the step it was started for', async () => {
    let done = false
    const calls = fakeServer({
      'GET /api/me': me(),
      'GET /api/goals': () => ({ body: [goal('a', 'A', { doneToday: done, doneStep: done ? 'Piece' : '', kind: 'project', next: piece('p1', 'Piece') })] }),
      'POST /api/goals/a/done': () => { done = true; return {} },
    })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)
    await start()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Piece')
    expect(screen.getByRole('timer')).toHaveTextContent(/^(5:00|4:59)$/)
    act(() => { vi.advanceTimersByTime(4 * 60_000) })
    expect(screen.getByRole('timer')).toHaveTextContent(/^(1:00|0:5\d)$/)
    act(() => { vi.advanceTimersByTime(61_000) })
    expect(screen.queryByRole('timer')).toBeNull()
    expect(screen.getByText('Time is up. Did you do it?')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'I did it' }))
    expect(await screen.findByRole('checkbox', { name: /, A$/ })).toBeChecked()
    expect(calls.find((c) => c.route === 'POST /api/goals/a/done')!.body).toEqual({ level: 'medium', pieceId: 'p1' })
    expect(localStorage.getItem('dimmer-timer')).toBeNull()
  })

  it('goes on after leaving the page, and keeps its step when the energy changes', async () => {
    fakeServer({ 'GET /api/me': me(), 'GET /api/goals': { body: [goal('a', 'A'), goal('b', 'B')] } })
    render(<App />)
    await start('15 minutes')
    await user.click(screen.getByRole('button', { name: 'Back' }))
    const running = await screen.findByRole('button', { name: 'Timer is running: A' })
    expect(running).toHaveTextContent(/^1[45]:\d\d left$/)
    expect(screen.getByRole('button', { name: 'Timer: B' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Low' }))
    await user.click(running)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('A medium')
    await user.click(screen.getByRole('button', { name: 'Stop the timer' }))
    expect(screen.getByRole('button', { name: '5 minutes' })).toBeVisible()
  })

  it('starts 10 minutes of the step on a low day', async () => {
    setEnergy('low')
    const calls = fakeServer({ 'GET /api/me': me(), 'GET /api/goals': { body: [goal('a', 'A', { kind: 'project', next: piece('p1', 'Piece') })] }, 'POST /api/goals/a/done': {} })
    render(<App />)
    await start()
    await user.click(screen.getByRole('button', { name: 'I did it' }))
    await waitFor(() => expect(calls.find((c) => c.route === 'POST /api/goals/a/done')!.body).toEqual({ level: 'low', pieceId: 'p1' }))
  })

  it('stays when saving fails, and says why', async () => {
    fakeServer({ 'GET /api/me': me(), 'GET /api/goals': { body: [goal('a', 'A')] }, 'POST /api/goals/a/done': { status: 500, body: { message: 'Something went wrong on our side. Try again.' } } })
    render(<App />)
    await start()
    await user.click(screen.getByRole('button', { name: 'I did it' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side')
    expect(screen.getByRole('button', { name: 'I did it' })).toBeEnabled()
  })

  it('goes on past midnight, and counts for the day it was started on', async () => {
    const calls = fakeServer({ 'GET /api/me': me(), 'GET /api/goals': { body: [goal('a', 'A', { week: [{ date: '2027-01-05', done: false }, { date: '2027-01-06', done: false }] })] }, 'POST /api/goals/a/done': {} })
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(2027, 0, 5, 23, 50) })
    user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)
    await start('25 minutes')
    await act(async () => { await vi.advanceTimersByTimeAsync(11 * 60_000) })
    expect(screen.getByRole('timer')).toHaveTextContent(/^1[34]:/)
    await act(async () => { await vi.advanceTimersByTimeAsync(15 * 60_000) })
    await user.click(screen.getByRole('button', { name: 'I did it' }))
    expect(await screen.findByRole('checkbox', { name: 'A medium, A' })).not.toBeChecked() // today is a new day
    expect(calls.find((c) => c.route === 'POST /api/goals/a/done')!.body).toEqual({ level: 'medium', day: '2027-01-05' })
  })

  it('leaves its page when the step was finished on another phone, and does not come back to it', async () => {
    let done = false
    fakeServer({ 'GET /api/me': me(), 'GET /api/goals': () => ({ body: [goal('a', 'A', { doneToday: done, doneStep: done ? 'A medium' : '' })] }), 'DELETE /api/goals/a/done': () => { done = false; return {} } })
    render(<App />)
    await start()
    done = true
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    const step = await screen.findByRole('checkbox', { name: /, A$/ })
    await waitFor(() => expect(window.history.state.view).toEqual({ tab: 'Today' }))
    await user.click(step)
    expect(await screen.findByRole('button', { name: 'Timer: A' })).toBeVisible()
  })

  it('follows another tab, and warns before it ends another timer', async () => {
    fakeServer({ 'GET /api/me': me(), 'GET /api/goals': { body: [goal('a', 'A'), goal('b', 'B')] } })
    render(<App />)
    await start()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    await user.click(await screen.findByRole('button', { name: 'Timer: B' }))
    expect(screen.getByText('The timer for "A medium" is still running. Starting here ends it.')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    await screen.findByRole('button', { name: 'Timer is running: A' })
    localStorage.removeItem('dimmer-timer')
    act(() => { window.dispatchEvent(new Event('storage')) })
    expect(screen.getByRole('button', { name: 'Timer: A' })).toBeVisible()
  })

  it('shows the whole step on a day with much energy', async () => {
    setEnergy('full')
    fakeServer({ 'GET /api/me': me(), 'GET /api/goals': { body: [goal('a', 'A', { kind: 'project', next: piece('p1', 'Piece'), pieces: [piece('p1', 'Piece'), piece('p2', 'More')] })] } })
    render(<App />)
    await start()
    expect(screen.getByText('Then: More')).toBeVisible()
  })

  it('ignores a timer that cannot be read', async () => {
    localStorage.setItem('dimmer-timer', '{"goalId":7}')
    vi.resetModules()
    const { timerNow } = await import('./lib/timer')
    expect(timerNow()).toBeUndefined()
  })

  it('writes seconds with two digits', () => {
    expect([0, 9, 65, 1500].map(clock)).toEqual(['0:00', '0:09', '1:05', '25:00'])
  })
})

describe('notes', () => {
  it('writes, changes and removes a note about a finished step', async () => {
    let note = ''
    const calls = fakeServer({
      'GET /api/me': me(),
      'GET /api/goals': () => ({ body: [goal('a', 'A', { doneToday: true, doneStep: 'A medium', note })] }),
      'PUT /api/goals/a/note': (body) => { note = (body as { note: string }).note; return {} },
    })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Write a note: A' }))
    await user.type(screen.getByLabelText('How did it go? A'), '  It rained,  and I went {Enter}')
    await user.click(await screen.findByRole('button', { name: 'Change your note: It rained, and I went' }))
    expect(calls.find((c) => c.route.startsWith('PUT'))!.body).toEqual({ day: today(), note: 'It rained, and I went' })
    await user.clear(screen.getByLabelText('How did it go? A'))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('button', { name: 'Write a note: A' })).toBeVisible()
    expect(note).toBe('')
  })

  it('keeps what was typed when saving fails', async () => {
    fakeServer({ 'GET /api/me': me(), 'GET /api/goals': { body: [goal('a', 'A', { doneToday: true, doneStep: 'x' })] }, 'PUT /api/goals/a/note': { status: 500, body: {} } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Write a note: A' }))
    await user.type(screen.getByLabelText('How did it go? A'), 'Good')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toBeVisible()
    expect(screen.getByLabelText('How did it go? A')).toHaveValue('Good')
  })

  it('gives the keyboard back to its button', async () => {
    fakeServer({ 'GET /api/me': me(), 'GET /api/goals': { body: [goal('a', 'A', { doneToday: true, doneStep: 'x' })] } })
    render(<App />)
    const button = await screen.findByRole('button', { name: 'Write a note: A' })
    expect(button).not.toHaveFocus()
    await user.click(button)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Write a note: A' })).toHaveFocus()
  })

  it('keeps what someone is writing at midnight, for the day it is about', async () => {
    const calls = fakeServer({ 'GET /api/me': me(), 'GET /api/goals': { body: [goal('a', 'A', { doneToday: true, doneStep: 'x' })] }, 'PUT /api/goals/a/note': {} })
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(2027, 0, 5, 23, 58) })
    user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Write a note: A' }))
    await user.type(screen.getByLabelText('How did it go? A'), 'Long thoughts')
    await act(async () => { await vi.advanceTimersByTimeAsync(3 * 60_000) })
    expect(calls.find((c) => c.route.startsWith('PUT'))!.body).toEqual({ day: '2027-01-05', note: 'Long thoughts' })
  })

  it('forgets a note that was cancelled', async () => {
    const calls = fakeServer({ 'GET /api/me': me(), 'GET /api/goals': { body: [goal('a', 'A', { doneToday: true, doneStep: 'x' })] } })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Write a note: A' }))
    await user.type(screen.getByLabelText('How did it go? A'), 'No')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Board' }))
    expect(calls.some((c) => c.route.startsWith('PUT'))).toBe(false)
  })

  it('offers none before the step is done', async () => {
    fakeServer({ 'GET /api/me': me(), 'GET /api/goals': { body: [goal('a', 'A')] } })
    render(<App />)
    await screen.findByRole('button', { name: 'Timer: A' })
    expect(screen.queryByRole('button', { name: /note/ })).toBeNull()
  })

  it('shows them again when looking back', async () => {
    fakeServer({
      'GET /api/me': me(), 'GET /api/goals': { body: [goal('a', 'A')] },
      'GET /api/review?period=week': { body: { from: '2027-01-04', to: '2027-01-10', earlier: false, later: false, goals: [], advice: null, notes: [{ goalId: 'a', date: '2027-01-05', note: '<b>Felt light</b>' }] } },
    })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Goals' }))
    await user.click(screen.getByRole('button', { name: 'Am I closer?' }))
    expect(await screen.findByRole('region', { name: 'What you wrote' })).toHaveTextContent('<b>Felt light</b>A, 5 Jan')
  })
})

describe('the calendar link', () => {
  const settings = async () => { await user.click(await screen.findByRole('button', { name: 'Settings' })) }

  it('makes one, shows it once and turns it off', async () => {
    let on = false
    fakeServer({
      'GET /api/me': () => me({ calendar: on }), 'GET /api/goals': { body: [goal('a', 'A')] },
      'POST /api/calendar-link': () => { on = true; return { body: { calendar: 'secret' } } },
      'DELETE /api/calendar-link': () => { on = false; return {} },
    })
    render(<App />)
    await settings()
    expect(screen.queryByRole('button', { name: 'Turn off the calendar link' })).toBeNull()
    expect(screen.getByText(/at your reminder time, \d\d:\d\d, and each next one/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Make a calendar link' }))
    const address = `${window.location.origin}/api/calendar/secret.ics`
    expect(await screen.findByLabelText('Your calendar link')).toHaveValue(address)

    cleanup() // opened again, the secret is gone, but it is still on
    window.history.replaceState(null, '', '/#today')
    render(<App />)
    await settings()
    expect(await screen.findByText(/^A calendar link is on\./)).toBeVisible()
    expect(screen.queryByLabelText('Your calendar link')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Turn off the calendar link' }))
    expect(await screen.findByRole('button', { name: 'Make a calendar link' })).toBeVisible()
  })

  it('goes away with the other phones', async () => {
    let on = true
    fakeServer({ 'GET /api/me': () => me({ calendar: on }), 'GET /api/goals': { body: [goal('a', 'A')] }, 'POST /api/sign-out-others': () => { on = false; return { body: { restore: 'new' } } } })
    render(<App />)
    await settings()
    await user.click(await screen.findByRole('button', { name: 'Sign out other phones' }))
    expect(await screen.findByRole('button', { name: 'Make a calendar link' })).toBeVisible()
  })
})
