import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { App } from './App'
import * as install from './lib/install'
import { dateOf } from './lib/month'
import * as photo from './lib/photo'
import * as push from './lib/push'
import { setLanguage } from './lib/words'
import { fakeServer, goal } from './test/server'

// Found by using the whole app from the first visit to a year later.
const me = { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, pushKey: 'key', remindAt: '19:30', boardLines: [], ai: false, language: 'en', breakUntil: '', calendar: false }
let user = userEvent.setup()

beforeEach(() => {
  window.history.replaceState(null, '', '/#today')
  localStorage.clear()
  sessionStorage.clear()
  setLanguage('en')
  user = userEvent.setup()
  vi.spyOn(install, 'useInstall').mockReturnValue('installed')
  vi.spyOn(push, 'reminderState').mockResolvedValue('on')
  vi.spyOn(push, 'refreshReminders').mockResolvedValue()
})

it('shows the link to keep again after a reload, until it is saved', async () => {
  let joined = false
  fakeServer({
    'GET /api/me': () => (joined ? { body: me } : { status: 401, body: {} }),
    'GET /api/goals': { body: [] },
    'POST /api/join': () => { joined = true; return { body: { restore: 'secret-1' } } },
  })
  const first = render(<App />)
  await user.type(await screen.findByLabelText('Invite code or restore link'), 'a-good-code')
  await user.click(screen.getByRole('button', { name: 'Join' }))
  await screen.findByLabelText('Your restore link')
  first.unmount()
  const second = render(<App />)
  expect(await screen.findByLabelText('Your restore link')).toHaveValue(`${window.location.origin}/restore#secret-1`)
  await user.click(screen.getByRole('button', { name: 'I saved it, go on' }))
  expect(sessionStorage).toHaveLength(0)
  second.unmount()
  render(<App />)
  expect(await screen.findByRole('button', { name: 'Write my own goal' })).toBeVisible()
})

it('never shows the link of another board after opening one', async () => {
  sessionStorage.setItem('dimmer-new-link', 'other-board')
  window.history.replaceState(null, '', '/restore#mine')
  fakeServer({ 'GET /api/me': { body: me }, 'GET /api/goals': { body: [goal('a', 'A')] }, 'POST /api/restore': {} })
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Open my board here' }))
  expect(await screen.findByRole('list', { name: 'To do today' })).toBeVisible()
  expect(screen.queryByLabelText('Your restore link')).toBeNull()
})

it('keeps the new link when an answer from before joining comes late', async () => {
  let late: (reply: { status: number; body: unknown }) => void = () => {}
  let asked = 0
  fakeServer({
    'GET /api/me': () => (++asked === 2 ? new Promise((r) => { late = r }) : asked === 1 ? { status: 401, body: {} } : { body: me }),
    'GET /api/goals': { body: [] },
    'POST /api/join': { body: { restore: 'secret-1' } },
  })
  render(<App />)
  await user.type(await screen.findByLabelText('Invite code or restore link'), 'a-good-code')
  document.dispatchEvent(new Event('visibilitychange')) // back from copying the code
  await user.click(screen.getByRole('button', { name: 'Join' }))
  late({ status: 401, body: {} })
  expect(await screen.findByLabelText('Your restore link')).toBeVisible()
  await new Promise((r) => setTimeout(r, 30))
  expect(screen.getByLabelText('Your restore link')).toBeVisible()
  expect(sessionStorage).toHaveLength(1)
})

it('stops showing the link when another tab opened another board', async () => {
  sessionStorage.setItem('dimmer-new-link', 'secret-1')
  fakeServer({ 'GET /api/me': { body: me }, 'GET /api/goals': { body: [] } })
  render(<App />)
  await screen.findByLabelText('Your restore link')
  const tab = new BroadcastChannel('dimmer-link')
  tab.postMessage('changed')
  await waitFor(() => expect(screen.queryByLabelText('Your restore link')).toBeNull())
  tab.close()
  expect(sessionStorage).toHaveLength(0)
})

it('forgets the link to keep when the session is over', async () => {
  sessionStorage.setItem('dimmer-new-link', 'secret-1')
  fakeServer({ 'GET /api/me': { status: 401, body: {} } })
  render(<App />)
  await screen.findByLabelText('Invite code or restore link')
  expect(sessionStorage).toHaveLength(0)
})

it('asks again which goal the next to-do is for', async () => {
  const calls = fakeServer({ 'GET /api/me': { body: me }, 'GET /api/goals': { body: [goal('a', 'A')] }, 'POST /api/todos': {} })
  render(<App />)
  await user.type(await screen.findByLabelText('Add a to-do'), 'Buy shoes')
  await user.selectOptions(screen.getByLabelText('For which goal?'), 'For: A')
  await user.click(screen.getByRole('button', { name: 'Add' }))
  await waitFor(() => expect(screen.getByLabelText('Add a to-do')).toHaveValue(''))
  expect(calls.find((c) => c.route === 'POST /api/todos')?.body).toMatchObject({ goalId: 'a' })
  await user.type(screen.getByLabelText('Add a to-do'), 'Call mum')
  expect(screen.getByLabelText('For which goal?')).toHaveDisplayValue('No goal')
})

it('keeps saying that a photo could not be opened after the others are saved', async () => {
  vi.spyOn(crypto, 'randomUUID').mockReturnValue('11111111-1111-4111-8111-111111111111')
  vi.spyOn(photo, 'shrinkPhoto').mockResolvedValueOnce(new Blob(['x'])).mockRejectedValueOnce(new Error('broken'))
  const calls = fakeServer({ 'GET /api/me': { body: me }, 'GET /api/goals': { body: [goal('a', 'A')] }, 'PUT /api/board': {}, 'PUT /api/board/photos/11111111-1111-4111-8111-111111111111': {} })
  render(<App />)
  await screen.findByRole('list', { name: 'To do today' })
  await user.click(screen.getByRole('button', { name: 'Board' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Arrange' })).toBeEnabled())
  await user.click(screen.getByRole('button', { name: 'Arrange' }))
  await user.upload(screen.getByLabelText('Your photos'), [new File(['x'], 'a.jpg', { type: 'image/jpeg' }), new File(['y'], 'b.jpg', { type: 'image/jpeg' })])
  await waitFor(() => expect(calls.some((c) => c.route === 'PUT /api/board')).toBe(true))
  await new Promise((r) => setTimeout(r, 50)) // the answer to the last save comes after it
  expect(screen.getByRole('alert')).toHaveTextContent("couldn't be opened")
})

it('saves another time with Enter', async () => {
  const calls = fakeServer({ 'GET /api/me': { body: me }, 'GET /api/goals': { body: [goal('a', 'A')] }, 'PUT /api/preferences': {} })
  render(<App />)
  await screen.findByRole('list', { name: 'To do today' })
  await user.click(screen.getByRole('button', { name: 'Settings' }))
  const field = screen.getByLabelText('Another time')
  await user.clear(field)
  await user.type(field, '18:45{Enter}')
  await waitFor(() => expect(calls.find((c) => c.route === 'PUT /api/preferences')?.body).toMatchObject({ remindAt: '18:45' }))
  expect(field).toHaveFocus()
  await user.tab()
  expect(calls.filter((c) => c.route === 'PUT /api/preferences')).toHaveLength(1)
})

it('says when the date of a goal has passed', async () => {
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  fakeServer({ 'GET /api/me': { body: me }, 'GET /api/goals': { body: [goal('a', 'A', { deadline: dateOf(yesterday) }), goal('b', 'B', { deadline: dateOf(new Date()) })] } })
  render(<App />)
  await screen.findByRole('list', { name: 'To do today' })
  await user.click(screen.getByRole('button', { name: 'Goals' }))
  const passed = /has passed/
  const [a, b] = within(screen.getByRole('list', { name: 'Goals' })).getAllByRole('button', { name: /^[AB]/ })
  expect(screen.getByText(passed)).toBeVisible()
  await user.click(b!)
  expect(screen.queryByText(passed)).toBeNull()
  expect(a).toBeVisible()
})
