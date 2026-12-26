import { goal } from '../test/server'
import { HEIGHT, WIDTH, tilesFor, wrap } from './poster'

it.each([0, 1, 3, 4, 5, 9, 20])('fills the whole picture with %i goals', (n) => {
  const goals = Array.from({ length: n }, (_, i) => goal(`g${i}`, `Goal ${i}`))
  const tiles = tilesFor(goals)
  expect(tiles.filter((tile) => tile.text)).toHaveLength(n)
  const columns = new Map<number, typeof tiles>()
  for (const tile of tiles) columns.set(Math.round(tile.x), [...(columns.get(Math.round(tile.x)) ?? []), tile])
  expect(Math.max(...tiles.map((tile) => tile.x + tile.width))).toBeCloseTo(WIDTH - 14)
  for (const column of columns.values()) expect(Math.max(...column.map((tile) => tile.y + tile.height))).toBeCloseTo(HEIGHT - 14)
  expect(Math.min(...tiles.map((tile) => tile.height))).toBeGreaterThan(100)
})

it('breaks a sentence between words', () => {
  expect(wrap('I run far and enjoy it.', (s) => s.length, 10)).toEqual(['I run far', 'and enjoy', 'it.'])
})
