import { beforeEach, expect, it } from 'vitest'
import { goal, piece } from '../test/server'
import { nextLine } from './week'
import { setLanguage } from './words'

const now = new Date(2027, 0, 7, 12) // a Thursday
beforeEach(() => setLanguage('en'))

it('says what comes next for a goal, and when', () => {
  const trip = (due: string | null) => goal('a', 'Trip', { kind: 'project', week: [], next: piece('p', 'Pick the place', { due }) })
  expect(nextLine(trip('2027-01-08'), now, 'medium')).toBe('Tomorrow: Pick the place')
  expect(nextLine(trip('2027-01-10'), now, 'medium')).toBe('Sunday: Pick the place')
  expect(nextLine(trip('2027-02-14'), now, 'medium')).toMatch(/^14 Feb.*: Pick the place$/)
  expect(nextLine(trip(null), now, 'medium')).toBe('Next: Pick the place')
  expect(nextLine(trip('2027-01-02'), now, 'medium')).toBe('Next: Pick the place') // it waits for a new day
  expect(nextLine({ ...trip(null), next: null }, now, 'medium')).toBe('')

  const run = goal('b', 'Run', { week: [{ date: '2027-01-07', done: false }], usual: [1, 4] })
  expect(nextLine(run, now, 'low')).toBe('Today: Run low')
  expect(nextLine({ ...run, doneToday: true }, now, 'low')).toBe('Monday: Run medium') // next week
  expect(nextLine({ ...run, reached: '2027-01-06' }, now, 'low')).toBe('')

  const save = goal('c', 'Save', { start: 0, target: 1000, unit: 'USD', lastAmount: 25, week: [{ date: '2027-01-08', done: false }] })
  expect(nextLine(save, now, 'medium')).toBe('Tomorrow: Add 25 USD')
})
