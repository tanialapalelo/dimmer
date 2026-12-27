import { goal } from '../test/server'
import { pinsFor, resized } from './pins'
import { SHAPES, balanced, firstPins, fitting, refit, tilesFor, wrap, type Frame, type Shape } from './poster'

const board = (n: number) => pinsFor(Array.from({ length: n }, (_, i) => goal(`g${i}`, `Goal ${i}`)), ['Calm.'], 1, ['p1']).filter((p) => p.kind !== 'way')
const shapes = Object.keys(SHAPES) as Shape[]

describe.each(shapes)('a picture for %s', (shape) => {
  const { width, height, columns, least, most } = SHAPES[shape]

  it.each([1, 4, 20])('is full with %i goals, however many columns', (n) => {
    for (const year of [true, false]) for (let c = least; c <= most; c++) {
      const frame: Frame = { shape, columns: c, year }
      const tiles = tilesFor(firstPins(board(n), frame).shown, frame)
      const byColumn = new Map<number, typeof tiles>()
      for (const tile of tiles) byColumn.set(Math.round(tile.x), [...(byColumn.get(Math.round(tile.x)) ?? []), tile])
      expect(byColumn.size).toBe(c)
      expect(Math.max(...tiles.map((tile) => tile.x + tile.width))).toBeCloseTo(width - 14)
      for (const column of byColumn.values()) expect(Math.max(...column.map((tile) => tile.y + tile.height))).toBeCloseTo(height - 14)
      for (const tile of tiles) expect(tile.height / tile.width).toBeGreaterThan(0.3)
    }
  })

  it('stays full with only one photo left', () => {
    const [tile] = tilesFor(board(1).slice(0, 1), { shape, columns, year: false })
    expect(tile).toMatchObject({ x: 14, y: 14, width: width - 28, height: height - 28 })
  })
})

const phone: Frame = { shape: 'phone', columns: 3, year: true }

it('starts with sentences and own photos, in the order of the board', () => {
  const pins = board(3)
  const { shown, spare } = firstPins(pins, phone)
  const ids = shown.map((p) => p.id)
  for (const id of ['say-g0', 'say-g1', 'say-g2', 'own-p1']) expect(ids).toContain(id)
  expect(shown.some((p) => p.kind === 'words')).toBe(true)
  expect(ids).toEqual(pins.map((p) => p.id).filter((id) => ids.includes(id)))
  expect(shown.length + spare.length).toBe(pins.length)
})

it('has room for more when the photos are smaller', () => {
  expect(fitting(board(4), { ...phone, columns: 4 })).toBeGreaterThan(fitting(board(4), { ...phone, columns: 2 }))
})

it('gives a taller photo more room than the others in its column', () => {
  const { shown } = firstPins(board(3), phone)
  const before = tilesFor(shown, phone)
  const last = before.at(-1)!
  const after = tilesFor(resized(shown, last.pin.id, 0.4), phone).find((tile) => tile.pin.id === last.pin.id)!
  expect(after.height).toBeGreaterThan(last.height)
})

it('comes back as it was after another shape', () => {
  const edited = firstPins(board(6), phone)
  const square: Frame = { ...phone, shape: 'square' }
  const small = refit(edited, square, false)
  expect(small.shown.length).toBeLessThan(edited.shown.length)
  expect(small.shown.every((p) => p.kind === 'say')).toBe(true) // the goals stay the longest
  expect(refit(edited, { ...phone, shape: 'laptop', columns: 7 }, false).shown.slice(0, edited.shown.length)).toEqual(edited.shown)
  expect(refit(edited, phone, true)).toEqual(edited)
})

it('leaves no word alone on the last line', () => {
  expect(balanced('I run far and enjoy it.', (s) => s.length, 20)).toEqual(['I run far and', 'enjoy it.'])
})

it('breaks a sentence between words', () => {
  expect(wrap('I run far and enjoy it.', (s) => s.length, 10)).toEqual(['I run far', 'and enjoy', 'it.'])
})
