import cases from '../../../internal/goals/testdata/spread.json'
import { spreadDates, usualDays } from './spread'

it.each(cases)('chooses the same dates as the server: $name', ({ start, today, lastDone, deadline, full, steps, want }) => {
  const asked = steps.map((s) => ({ due: s === 'none' ? null : s, own: s !== null }))
  expect(spreadDates(asked, { start, today, lastDone, deadline, full: (d) => (full as string[]).includes(d) })).toEqual(want)
})

it('chooses days of the week like the server', () => {
  expect(usualDays(3, [])).toEqual([1, 3, 5])
  expect(usualDays(2, [[1, 3, 5]])).toEqual([4, 7])
  expect(usualDays(7, [])).toEqual([1, 2, 3, 4, 5, 6, 7])
  expect(usualDays(1, [[1], [1], [1]])).toEqual([2])
})
