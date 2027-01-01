import { goal } from '../test/server'
import { YEAR_ON_BOARD, inColumns, pinsFor, placed, resized } from './pins'
import { SHAPES, balanced, fitting, layOut, sizeOf, wrap, type Frame } from './poster'
import { screenFrom } from './screen'

const board = (n: number) => pinsFor(Array.from({ length: n }, (_, i) => goal(`g${i}`, `Goal ${i}`)), ['Calm.'], 1, ['p1'])
const shapes = Object.keys(SHAPES) as (keyof typeof SHAPES)[]
const ids = (pins: { id: string }[]) => pins.map((p) => p.id)

function columnsOf({ tiles }: ReturnType<typeof layOut>) {
  const columns = new Map<number, typeof tiles>()
  for (const tile of tiles) columns.set(Math.round(tile.x), [...(columns.get(Math.round(tile.x)) ?? []), tile])
  return [...columns.values()]
}

describe.each(shapes)('a picture for %s', (shape) => {
  const { columns, least, most } = SHAPES[shape]
  const { width, height } = sizeOf(shape)

  it.each([1, 4, 20])('is full with %i goals, however many columns, from the top of the board', (n) => {
    for (const year of [true, false]) for (let c = least; c <= most; c++) {
      const frame: Frame = { shape, columns: c, year }
      const pins = board(n)
      const picture = layOut(pins.slice(0, fitting(pins, frame)), frame)
      expect([picture.width, picture.height]).toEqual([width, height])
      const byColumn = columnsOf(picture)
      expect(byColumn).toHaveLength(c)
      expect(Math.max(...picture.tiles.map((tile) => tile.x + tile.width))).toBeCloseTo(width - 14)
      for (const column of byColumn) expect(Math.max(...column.map((tile) => tile.y + tile.height))).toBeCloseTo(height - 14)
      for (const tile of picture.tiles) expect(tile.height / tile.width).toBeGreaterThan(0.3)
    }
  })

  it('stays full with only one photo left, and can be empty', () => {
    const [tile] = layOut(board(1).slice(0, 1), { shape, columns, year: false }).tiles
    expect(tile).toMatchObject({ x: 14, y: 14, width: width - 28, height: height - 28 })
    expect(layOut([], { shape, columns, year: true }).tiles).toEqual([])
  })
})

it.each([
  ['iPhone 14', 390, 844, 3, true, 'phone', [1170, 2532]],
  ['iPhone SE', 375, 667, 2, true, 'phone', [1080, 1921]], // never smaller than usual
  ['Android on its side', 915, 412, 2.625, true, 'phone', [1082, 2402]],
  ['iPad', 820, 1180, 2, true, 'tablet', [1640, 2360]],
  ['MacBook Air', 1470, 956, 2, false, 'laptop', [2940, 1912]],
  ['a wide monitor', 2560, 1080, 1, false, 'laptop', [2560, 1080]],
] as const)('makes the picture as large as the screen of %s', (_, width, height, density, finger, kind, pixels) => {
  const screen = screenFrom(width, height, density, finger)
  expect(screen.kind).toBe(kind)
  const size = sizeOf(kind, screen)
  const real = [size.width * size.scale, size.height * size.scale]
  real.forEach((n, i) => expect(Math.abs(n - pixels[i]!)).toBeLessThanOrEqual(1))
  expect(sizeOf('story', screen)).toEqual({ width: 1080, height: 1920, scale: 1 })
  expect(sizeOf(kind === 'phone' ? 'laptop' : 'phone', screen).scale).toBe(1) // another device: the common size
})

it.each([2, 4, 6])('shows the whole board like the screen does, in %i columns', (columns) => {
  const pins = board(6)
  const frame: Frame = { shape: 'board', columns, year: true }
  expect(fitting(pins, frame)).toBe(pins.length)
  const picture = layOut(pins, frame)
  const byColumn = columnsOf(picture)
  expect(byColumn.map((column) => ids(column.map((tile) => tile.pin)))).toEqual(inColumns(pins, columns, YEAR_ON_BOARD).map(ids))
  for (const column of byColumn) expect(column.at(-1)!.y + column.at(-1)!.height).toBeCloseTo(picture.height - 14)
  for (const tile of picture.tiles) expect(tile.height / tile.width / tile.pin.height).toBeCloseTo(1, 0) // hardly stretched
})

const phone: Frame = { shape: 'phone', columns: 3, year: true }

it('has room for more when the photos are smaller', () => {
  expect(fitting(board(4), { ...phone, columns: 4 })).toBeGreaterThan(fitting(board(4), { ...phone, columns: 2 }))
})

it('gives a taller photo more room than the others in its column', () => {
  const pins = board(3).slice(0, 12)
  const last = layOut(pins, phone).tiles.at(-1)!
  const after = layOut(resized(pins, last.pin.id, 0.4), phone).tiles.find((tile) => tile.pin.id === last.pin.id)!
  expect(after.height).toBeGreaterThan(last.height)
})

it('puts a pin in the place of another, or at the top', () => {
  const [a, b, c, d] = board(1) as [never, never, never, never]
  expect(placed([a, b, c], d, (b as { id: string }).id)).toEqual([a, d, b, c])
  expect(placed([a, b, c], c)).toEqual([c, a, b])
})

it('leaves no word alone on the last line', () => {
  expect(balanced('I run far and enjoy it.', (s) => s.length, 20)).toEqual(['I run far and', 'enjoy it.'])
})

it('breaks a sentence between words', () => {
  expect(wrap('I run far and enjoy it.', (s) => s.length, 10)).toEqual(['I run far', 'and enjoy', 'it.'])
})
