import { addMonths, dateOf, daysOf, monthName, monthOf } from './month'

it('writes local dates like the API', () => {
  expect(monthOf(new Date(2027, 0, 5, 23, 59))).toBe('2027-01')
  expect(dateOf(new Date(2027, 0, 5, 0, 1))).toBe('2027-01-05')
})

it('steps over the new year', () => {
  expect(addMonths('2026-12', 1)).toBe('2027-01')
  expect(addMonths('2027-01', -1)).toBe('2026-12')
})

it('lays a month out from Monday', () => {
  expect(daysOf('2026-12').empty).toBe(1) // a Tuesday
  expect(daysOf('2026-11').empty).toBe(6) // a Sunday
  expect(daysOf('2027-02').empty).toBe(0) // a Monday
  expect(daysOf('2027-02').days).toHaveLength(28)
  expect(daysOf('2028-02').days).toHaveLength(29)
  expect(monthName('2027-01')).toBe('January 2027')
})
