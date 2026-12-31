import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { App } from './App'
import { fakeServer, goal } from './test/server'

it('asks once after the first week whether the plan fits, and says what changed', async () => {
  const user = userEvent.setup()
  let asksPace = true
  const me = () => ({ body: { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, pushKey: 'key', remindAt: '19:30', boardLines: [], ai: false, language: 'en', breakUntil: '', asksPace } })
  const calls = fakeServer({ 'GET /api/me': me, 'GET /api/goals': { body: [goal('a', 'Job')] }, 'PUT /api/pace': () => { asksPace = false; return {} } })
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Too much' }))
  expect(await screen.findByText(/one day less/)).toBeVisible()
  expect(calls).toContainEqual({ route: 'PUT /api/pace', body: { pace: 'less' } })
  expect(screen.queryByRole('button', { name: 'Too much' })).toBeNull()
})
