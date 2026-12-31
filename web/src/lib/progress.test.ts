import { goal } from '../test/server'
import { ideaFor } from './ideas'
import { matchBoard } from './photo'
import { picturesOf } from './photos'
import { arrangedPins, inColumns, pinsFor, toSaved, trade } from './pins'
import { amount, boardYear, progressOf, readNumber, rungs, suggested, withAmount, written } from './progress'

const piece = (title: string, done = false, heading = false) => ({ id: title, title, heading, done, doneOn: null, due: null, own: false })

describe('breaking a goal down', () => {
  const save = goal('a', 'Save', { start: 0, target: 1200, value: 100, deadline: '2027-12-31' })

  it('splits a number from where it stands now', () => {
    const steps = rungs(save, new Date(2027, 1, 10, 20)) // a Wednesday
    expect(steps.map((s) => [s.label, s.date])).toEqual([['The goal', '2027-12-31'], ['This quarter', '2027-03-31'], ['This month', '2027-02-28'], ['This week', '2027-02-14']])
    expect(steps.map((s) => s.value)).toEqual([1200, 270, 160, 110]) // round numbers
  })

  it('keeps small numbers as they are', () => {
    expect(rungs(goal('a', 'Read', { start: 0, target: 12, deadline: '2027-12-31' }), new Date(2027, 1, 10)).at(-1)!.value).toBeCloseTo(0.148, 2)
  })

  it('leaves out what adds nothing', () => {
    expect(rungs(save, new Date(2027, 11, 30)).map((s) => s.label)).toEqual(['The goal'])
    expect(rungs(save, new Date(2027, 11, 31))).toEqual([])
    expect(rungs(goal('a', 'Read'))).toEqual([])
  })

  it('suggests an amount that fits the pace, or the last one', () => {
    const now = new Date(2027, 0, 1)
    const saving = goal('a', 'Save', { start: 0, target: 24e6, deadline: '2027-12-31', perWeek: 1 })
    expect((['low', 'medium', 'full'] as const).map((l) => suggested(saving, l, now))).toEqual([250000, 450000, 700000])
    expect((['low', 'medium', 'full'] as const).map((l) => suggested({ ...saving, lastAmount: 500000 }, l, now))).toEqual([250000, 500000, 750000])
    expect(suggested({ ...saving, lastAmount: 500000, value: 23.9e6 }, 'medium', now)).toBe(100000)
    expect((['low', 'medium', 'full'] as const).map((l) => suggested(goal('b', 'Read', { start: 0, target: 12, lastAmount: 1 }), l, now))).toEqual([1, 1, 2])
    expect(suggested(goal('a', 'Calm'), 'medium', now)).toBeUndefined()
  })

  it('counts steps but not headings, and goes down for a number that should', () => {
    expect(progressOf(goal('a', 'Run', { pieces: [piece('1', false, true), piece('x', true), piece('y'), piece('2'), piece('3')] }))).toBe(0.25)
    expect(progressOf(goal('a', 'Weight', { start: 70, target: 60, value: 67.5 }))).toBe(0.25)
    expect(progressOf(goal('a', 'Calm'))).toBeUndefined()
  })

  it('reads numbers the Indonesian and the English way', () => {
    expect(['5.000.000', '5,000,000', '5.000', '67.5', '67,5', '1.234,5', '1,234.5', '0.125', ' 24 000 ', '-3'].map(readNumber)).toEqual([5e6, 5e6, 5000, 67.5, 67.5, 1234.5, 1234.5, 0.125, 24000, -3])
    expect(['', '5 juta', '1.2.3', '5e6', '1,23,456'].map(readNumber)).toEqual([undefined, undefined, undefined, undefined, undefined])
    expect([24e6, 67.5, 0.25].map((n) => readNumber(written(n)))).toEqual([24e6, 67.5, 0.25])
  })

  it('shows the coming year from December on', () => {
    expect([boardYear(new Date(2026, 11, 26)), boardYear(new Date(2027, 0, 1)), boardYear(new Date(2027, 10, 30))]).toEqual([2027, 2027, 2027])
  })
})

describe('pictures', () => {
  it('fit the words of a goal, in English and Indonesian', () => {
    const first = (title: string) => ideaFor({ title }).photos[0]
    expect(['Save 10 million', 'Nabung', 'Run 10K', 'Baca 12 buku', 'Liburan ke Jepang', 'Belajar coding', 'Eat healthy'].map(first)).toEqual(['bw', 'bw', 'sun', 'page', 'wing', 'desk', 'salad'])
    expect(first('Brunch more')).toBe(first('Something else')) // no "run" inside "brunch"
  })

  it('differ between two goals about the same thing, and use her own photo', () => {
    const pictures = picturesOf([goal('a', 'Run 5k'), goal('b', 'Run 10k', { photoVersion: 3 })])
    expect(pictures.get('a')![0]).not.toBe(pictures.get('b')![0])
    expect(pictures.get('b')).toContain('/api/goals/b/photo?v=3')
  })

  it('fill the board, each once, in another order for another day', () => {
    const goals = [goal('a', 'Run', { photoVersion: 1 }), goal('b', 'Read')]
    const pins = pinsFor(goals, ['Small steps count.'], 5)
    expect(pins).toEqual(pinsFor(goals, ['Small steps count.'], 5))
    expect(pins.map((p) => p.id)).not.toEqual(pinsFor(goals, ['Small steps count.'], 6).map((p) => p.id))
    const all = pins.flatMap((p) => ('src' in p ? [p.src] : []))
    expect(all.every(Boolean)).toBe(true)
    expect(new Set(all).size).toBe(all.length)
    expect(all).toHaveLength(18)
    expect(all).toContain('/api/goals/a/photo?v=1')
    expect(new Set(pins.map((p) => p.id)).size).toBe(pins.length)

    const columns = inColumns(pins, 3, 0.7)
    expect(columns.flat()).toHaveLength(pins.length)
    const heights = columns.map((c) => c.reduce((sum, p) => sum + p.height, 0))
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(2.5)
  })

  it('keep the place someone gave them', () => {
    const goals = [goal('a', 'Run'), goal('b', 'Read')]
    const start = pinsFor(goals, ['Calm.'], 5, ['p1'])
    const { on, off } = arrangedPins(toSaved(start, []), goals, ['Calm.'], ['p1'])
    expect([on, off]).toEqual([start, []])

    // A goal, a sentence and a photo that are gone leave nothing behind; what is new comes first.
    const later = arrangedPins(toSaved(start, []), [goals[0]!, goal('c', 'Cook')], [], ['p2'])
    const ids = later.on.map((p) => p.id)
    expect(ids.slice(0, 4).sort()).toEqual(['own-p2', 'photo-c', 'say-c', 'way-c'])
    expect(ids.slice(4)).toEqual(start.map((p) => p.id).filter((id) => !/-b$|^words|own-p1/.test(id)))
    const all = later.on.flatMap((p) => ('src' in p ? [p.src] : []))
    expect(new Set(all).size).toBe(all.length)

    const [first, , third] = start
    const traded = trade(start, first!.id, third!.id)
    expect(traded.map((p) => p.height)).toEqual(start.map((p) => p.height))
    expect([traded[0]!.id, traded[2]!.id]).toEqual([third!.id, first!.id])
    expect(arrangedPins([{ id: 'fill-1', height: 1, photo: 'no-such-photo' }], [], [], []).on).toEqual([])
  })

  it('still fill the board with many goals', () => {
    const goals = Array.from({ length: 20 }, (_, i) => goal(`g${i}`, `Goal ${i}`))
    const pins = pinsFor(goals, [], 1)
    expect(pins).toHaveLength(60)
    expect(pins.every((p) => !('src' in p) || p.src)).toBe(true)
  })

  it('brings photos to one brightness', () => {
    const lightness = (from: number, to: number) => {
      const data = new Uint8ClampedArray(4 * 400)
      for (let i = 0; i < 400; i++) data.set([from + ((to - from) * i) / 400, from + ((to - from) * i) / 400, from + ((to - from) * i) / 400, 255], i * 4)
      matchBoard(data)
      return data.reduce((sum, n, i) => sum + (i % 4 === 3 ? 0 : n), 0) / 1200
    }
    const [dark, bright] = [lightness(0, 60), lightness(120, 255)]
    expect(Math.abs(dark - bright)).toBeLessThan(20)
    const flat = new Uint8ClampedArray([255, 255, 255, 255])
    matchBoard(flat)
    expect(flat[0]).toBeLessThan(230) // a white page doesn't shine
  })
})

describe('withAmount', () => {
  const debt = goal('a', 'Debt', { kind: 'number', start: 100, target: 0, value: 80, steps: 3 })
  it('brings a debt down, and counts one step a day', () => {
    const once = withAmount(debt, 30)
    expect(once).toMatchObject({ value: 50, added: 30, lastAmount: 30, doneToday: true, steps: 4 })
    expect(withAmount(once, 5)).toMatchObject({ value: 45, added: 35, steps: 4 })
  })
  it('leaves today open when it was for yesterday', () => {
    expect(withAmount(debt, 30, '2027-01-04')).toMatchObject({ value: 50, doneToday: false, yesterday: { done: true } })
  })
})

it('keeps the cents of money that has them', () => {
  expect([amount(12.5, 'USD'), amount(1234.56, 'EUR'), amount(500, 'USD'), amount(1234.56, 'IDR'), amount(67.5, 'kg')]).toEqual(['12.50 USD', '1,234.56 EUR', '500 USD', '1,235 IDR', '67.5 kg'])
})
