import type { Goal } from './api'
import { photoUrl } from './api'
import { ideaFor } from './ideas'
import { FILL, NAMES, ready } from './photos'

/** One thing on the board. */
export type Pin = { id: string; height: number } & ( // height as a part of its width
  | { kind: 'say' | 'photo'; src: string; goal?: Goal }
  | { kind: 'way'; goal: Goal }
  | { kind: 'words'; text: string }
)

/** The same numbers for the same seed, so the board only changes when it should. */
export function random(seed: number): () => number {
  let s = (seed % 2147483646) + 1
  return () => (s = (s * 48271) % 2147483647) / 2147483647
}

function shuffled<T>(list: T[], next: () => number): T[] {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j]!, copy[i]!]
  }
  return copy
}

const HEIGHTS = [1.2, 1.5, 1.35, 1.65]
const LEAST = 18 // photos, also for one goal

/** Everything on the board, mixed in another way for each seed. No photo appears twice while there are others. */
export function pinsFor(goals: Goal[], lines: string[], seed: number): Pin[] {
  const next = random(seed)
  const height = () => HEIGHTS[Math.floor(next() * HEIGHTS.length)]!
  const used = new Set<string>()
  const take = (names: string[]) => {
    const all = [...shuffled(names, next), ...shuffled(FILL, next), ...NAMES]
    const name = all.find((n) => !used.has(n)) ?? all[0]!
    used.add(name)
    return ready(name)
  }
  const says = goals.map((goal): Pin => ({ id: `say-${goal.id}`, kind: 'say', height: 1.5, goal, src: goal.photoVersion ? photoUrl(goal) : take(ideaFor(goal).photos) }))
  const others: Pin[] = [
    ...goals.map((goal): Pin => ({ id: `way-${goal.id}`, kind: 'way', height: 0.95, goal })),
    ...lines.map((text, i): Pin => ({ id: `words-${i}`, kind: 'words', height: 0.8, text })),
  ]
  const photos = goals.map((goal): Pin => ({ id: `photo-${goal.id}`, kind: 'photo', height: height(), goal, src: take(ideaFor(goal).photos) }))
  for (let i = says.length + photos.length; i < LEAST && used.size < NAMES.length; i++) photos.push({ id: `fill-${i}`, kind: 'photo', height: height(), src: take([]) })

  // Sentences, photos and words take turns, so no part of the board is only one of them.
  const piles = [shuffled(says, next), shuffled(photos, next), shuffled(others, next)]
  const total = piles.reduce((sum, p) => sum + p.length, 0)
  const pins: Pin[] = []
  const sizes = piles.map((p) => p.length)
  while (pins.length < total) {
    // The pile that is furthest behind its share goes next.
    const behind = piles.map((p, i) => (p.length ? (sizes[i]! - p.length + 0.5) / sizes[i]! : Infinity))
    pins.push(piles[behind.indexOf(Math.min(...behind))]!.shift()!)
  }
  return pins
}


/** Puts each pin in the column that is shortest so far. */
export function inColumns(pins: Pin[], count: number, start: number): Pin[][] {
  const columns = Array.from({ length: count }, () => [] as Pin[])
  const heights = columns.map((_, i) => (i === 0 ? start : 0)) // the year stands above the first one
  for (const pin of pins) {
    const i = heights.indexOf(Math.min(...heights))
    columns[i]!.push(pin)
    heights[i]! += pin.height + 0.05
  }
  return columns
}
