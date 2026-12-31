import { CURRENCIES, GIVE, MONTHLY, OWE, currency, inMoney, moneyOf, setCurrency } from './currency'

it('starts with the money of the place someone is in', () => {
  expect(moneyOf('Asia/Jakarta', false)).toBe('IDR') // also with a browser in English
  expect(moneyOf('Europe/Amsterdam', false)).toBe('EUR')
  expect(moneyOf('Europe/London', true)).toBe('GBP')
  expect(moneyOf('America/New_York', false)).toBe('USD')
  expect(moneyOf('UTC', true)).toBe('IDR')
  expect(moneyOf('UTC', false)).toBe('USD')
})

it('has four round amounts for each question in all money', () => {
  for (const c of CURRENCIES) for (const list of [MONTHLY[c], GIVE(c), OWE(c)]) {
    expect(list).toHaveLength(4)
    expect(list.every((n, i) => Number.isInteger(n) && n > (list[i - 1] ?? 0)), c).toBe(true)
  }
  expect(inMoney(6e6, 'IDR', 'USD')).toBe(1200)
})

it('remembers what someone chose', () => {
  setCurrency('EUR')
  expect(currency()).toBe('EUR')
  expect(localStorage.getItem('dimmer-currency')).toBe('EUR')
  setCurrency('IDR')
})
