import { CHOICES, GROUPS, has, mix, sameTitle, search, titleOf, wordsOf } from './catalog'
import { setCurrency } from './currency'
import { another, anotherStep, draftOf, inOther, inputFrom, otherMoney, lighten, missing, monthsUntil, optionsOf, type Ask } from './fit'
import { ideaFor } from './ideas'
import { readNumber } from './progress'
import { goal } from '../test/server'
import { setLanguage } from './words'

const now = new Date(2027, 0, 4)
const choice = (id: string) => CHOICES.find((c) => c.id === id)!
beforeEach(() => { setLanguage('en'); setCurrency('IDR') })

it('has about seventy goals in ten groups, each of them complete in two languages', () => {
  expect(GROUPS).toHaveLength(10)
  expect(CHOICES.length).toBeGreaterThanOrEqual(70)
  expect(new Set(CHOICES.map((c) => c.id)).size).toBe(CHOICES.length)
  for (const lang of ['en', 'id'] as const) {
    setLanguage(lang)
    expect(new Set(CHOICES.map((c) => titleOf(c))).size).toBe(CHOICES.length)
    for (const c of CHOICES) {
      const w = wordsOf(c)
      expect(c.asks.length, c.id).toBeGreaterThan(0)
      expect(c.asks.length, c.id).toBeLessThanOrEqual(2)
      expect(w.line.length, c.id).toBeLessThanOrEqual(60)
      if (c.kind === 'habit') for (const line of [w.low, w.medium, w.full]) expect(line!.split('|').length, c.id).toBeGreaterThan(1)
      if (c.kind === 'project') expect(w.steps!.length, c.id).toBeGreaterThan(4)
      if (c.kind === 'number') expect(w.unit!.length, c.id).toBeGreaterThan(0)
      for (const step of w.steps ?? []) expect(step.length).toBeLessThanOrEqual(80)
      expect(c.id_.steps?.length).toBe(c.en.steps?.length)
      const draft = draftOf(c, {}, [], now)
      expect(missing(draft), c.id).toBeUndefined()
      expect(draft.title, c.id).not.toContain('{')
      for (const ask of c.asks) expect(optionsOf(ask, c).length, `${c.id} ${ask}`).toBeGreaterThan(2)
    }
  }
})

it('never shows one photo twice on a screen, and each topic is known', () => {
  for (const list of [mix(), ...GROUPS.map(([g]) => CHOICES.filter((c) => c.group === g))]) {
    expect(new Set(list.map((c) => c.photo)).size).toBe(list.length)
  }
  for (const c of CHOICES) expect(ideaFor({ title: '', topic: c.topic }).title, c.id).not.toBe('')
  expect(new Set(mix().map((c) => c.group)).size).toBe(10)
})

it('finds goals in both languages, by all words', () => {
  expect(search('nabung umrah').map((c) => c.id)).toEqual(['umrah'])
  expect(search('5k').map((c) => c.id)).toEqual(['first-5k'])
  expect(search("QUR'AN").map((c) => c.id)).toEqual(['quran'])
  expect(search('zzz')).toEqual([])
})

it('starts small for someone who never did it, and adds for someone who often does', () => {
  const days = (often: string) => draftOf(choice('journal'), { often }, [], now)
  expect([days('never'), days('sometimes'), days('often')].map((d) => d.perWeek)).toEqual([2, 3, 4])
  // A number in a name is a promise: what someone picks is what they get.
  for (const part of ['week', 'weekend', 'any']) for (const times of ['2', '3', '4', '5']) {
    const d = draftOf(choice('exercise'), { times, days: part }, [], now)
    expect([d.title, d.days.length || d.perWeek]).toEqual([`Exercise ${times} times a week`, Number(times)])
  }
  // Every day stays every day: the amount changes.
  expect(draftOf(choice('eat-well'), { often: 'never' }, [], now)).toMatchObject({ perWeek: 7, medium: 'Eat a piece of fruit', low: 'Drink a glass of water' })
})

it('puts days where they fit', () => {
  expect(draftOf(choice('exercise'), { days: 'week' }, [], now).days).toEqual([1, 3, 5])
  expect(draftOf(choice('exercise'), { days: 'weekend' }, [], now)).toMatchObject({ days: [3, 6, 7], perWeek: 3, title: 'Exercise 3 times a week' })
  expect(draftOf(choice('family-time'), { days: 'weekend' }, [[6]], now).days).toEqual([7])
  expect(draftOf(choice('exercise'), { days: 'any' }, [], now).days).toEqual([])
})

it('works out amounts and dates', () => {
  expect(draftOf(choice('emergency'), { monthly: '500000', when: '6' }, [], now)).toMatchObject({ deadline: '2027-07-04', target: '3,000,000' })
  expect(draftOf(choice('emergency'), { monthly: '500000' }, [], now)).toMatchObject({ deadline: '2027-12-31', target: '5,500,000' })
  expect(draftOf(choice('books'), { count: '24' }, [], now).title).toBe('Read 24 books')
  expect(draftOf(choice('ielts'), { exam: '2027-03-20' }, [], now).deadline).toBe('2027-03-20')
  expect(draftOf(choice('dream-trip'), { when: '3' }, [], new Date(2027, 10, 30)).deadline).toBe('2028-02-29')
  expect(monthsUntil('2027-01-02', now)).toBe(1)
  setLanguage('id')
  expect(readNumber(draftOf(choice('emergency'), { monthly: '500000', when: '6' }, [], now).target)).toBe(3_000_000)
})

it('leaves out the steps someone already did', () => {
  const all = choice('thesis').en.steps!
  expect(draftOf(choice('thesis'), { start: 'half' }, [], now).steps.map((s) => s.title)).toEqual(all.slice(5))
  expect(draftOf(choice('thesis'), { start: 'begun' }, [], now).steps).toHaveLength(all.length - 1)
})

it('changes one line at a time, and comes back to the first', () => {
  const first = draftOf(choice('exercise'), {}, [], now)
  const seen = [first.medium]
  let d = another(first, 'medium')
  while (d.medium !== first.medium) { seen.push(d.medium); d = another(d, 'medium') }
  expect(seen.length).toBeGreaterThan(2)
  expect(another(first, 'low')).toEqual({ ...first, low: 'Do 10 squats' })
  expect(another({ ...first, medium: 'my own' }, 'medium').medium).toBe(first.medium)
  expect(another(draftOf(choice('books'), {}, [], now), 'target')).toMatchObject({ target: '24', title: 'Read 24 books' })
  for (const c of CHOICES) for (const line of c.kind === 'habit' ? ['title', 'line', 'low', 'medium', 'full'] as const : c.kind === 'number' ? ['title', 'line', 'target'] as const : ['title', 'line'] as const) {
    const draft = draftOf(c, {}, [], now)
    expect(another(draft, line)[line], `${c.id} ${line}`).not.toBe(draft[line])
  }
})

it('offers a step in another way, and then as it was', () => {
  const ways = [anotherStep('Pick a clinic')]
  while (ways.at(-1) !== 'Pick a clinic') ways.push(anotherStep(ways.at(-1)!))
  expect(ways).toHaveLength(3)
})

it('keeps a week with many goals light, but not by taking chosen days', () => {
  const drafts = ['body', 'journal', 'eat-well', 'language', 'buy-less'].map((id) => draftOf(choice(id), id === 'journal' ? { days: 'week' } : {}, [], now))
  const light = lighten(drafts)
  expect(light.reduce((sum, d) => sum + d.perWeek, 0)).toBeLessThanOrEqual(14)
  expect(light[1]!.days).toEqual([1, 3, 5])
  expect(light[2]!.perWeek).toBe(7)
  expect(light[0]!.perWeek).toBeLessThan(3)
  const promised = lighten(['exercise', 'journal', 'eat-well', 'language', 'buy-less'].map((id) => draftOf(choice(id), {}, [], now)))
  expect(promised[0]!.title).toBe('Exercise 3 times a week')
  expect(lighten([drafts[0]!], [goal('a', 'A', { perWeek: 13 })])[0]!.perWeek).toBe(1)
})

it('saves what the server needs for each kind', () => {
  const input = (id: string, answers: Partial<Record<Ask, string>> = {}) => inputFrom(draftOf(choice(id), answers, [], now))
  expect(input('exercise')).toMatchObject({ kind: 'habit', deadline: null, target: null, unit: '', stepMedium: 'Work out for 20 minutes' })
  expect(input('debt', { owe: '1000000' })).toMatchObject({ kind: 'number', start: 0, target: 1e6, unit: 'IDR', stepLow: '' })
  expect(input('passport')).toMatchObject({ kind: 'project', target: null, deadline: '2027-12-31' })
})

it('plans in the money of the person', () => {
  const dollars = otherMoney({ monthly: '500000', when: '6' }, 'USD')
  expect(dollars).toEqual({ monthly: '100', when: '6', currency: 'USD' })
  const plan = draftOf(choice('emergency'), dollars, [], now)
  expect(plan).toMatchObject({ target: '600', unit: 'USD' })
  expect(draftOf(choice('emergency'), { currency: 'EUR' }, [], now)).toMatchObject({ target: '1,200', unit: 'EUR' })
  expect(draftOf(choice('books'), { currency: 'EUR' }, [], now).unit).toBe('books')
  expect(optionsOf('owe', choice('debt'), 'USD').map((o) => o.label)).toEqual(['500 USD', '1,000 USD', '2,500 USD', '5,000 USD'])
  // In the plan the amount moves along, unless someone typed it.
  expect(inOther(plan, 'IDR')).toMatchObject({ target: '3,000,000', unit: 'IDR' })
  expect(inOther({ ...plan, target: '777', ownTarget: true }, 'IDR')).toMatchObject({ target: '777', unit: 'IDR' })
  expect(another(plan, 'target').target).toBe('1,200')
})

it('knows which goals someone has already', () => {
  const mine = (title: string, more = {}) => CHOICES.filter((c) => has(c, [goal('a', title, more)])).map((c) => c.id)
  // Each goal is found by its own name, in both languages and with the numbers a plan gives it, and by no other.
  for (const lang of ['en', 'id'] as const) {
    setLanguage(lang)
    for (const c of CHOICES) for (const n of [1, 2, 30]) expect(mine(titleOf(c, n, Math.min(7, n))), titleOf(c)).toEqual([c.id])
  }
  expect(mine('Emergency fund', { reached: '2027-02-01' })).toEqual([])
  expect(mine('My own thing')).toEqual([])
  expect(sameTitle(' emergency  Fund!', 'Emergency fund')).toBe(true)
})
