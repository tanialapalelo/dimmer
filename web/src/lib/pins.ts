import type { Goal, SavedPin } from './api'
import { boardPhotoUrl, photoUrl } from './api'
import { ideaFor, sayingOf } from './ideas'
import { FILL, NAMES, ready } from './photos'
import { fromServer, t } from './words'

/** One thing on the board. */
export type Pin = { id: string; height: number } & ( // height as a part of its width
  | { kind: 'say' | 'photo'; src: string; name?: string; goal?: Goal; text?: string } // name is set for a ready-made photo, text for words that were put on it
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

/** The words over the photo of a pin, if it has any. */
export const sayOf = (pin: Pin): string | undefined =>
  pin.kind === 'say' && pin.goal ? sayingOf(pin.goal) : pin.kind === 'photo' && pin.text ? pin.text : undefined

/** What someone hears or reads instead of seeing the pin. */
export function titleOf(pin: Pin): string {
  if (pin.kind === 'words') return fromServer(pin.text)
  if (pin.kind === 'way') return t('{goal}, progress', { goal: pin.goal.title })
  const say = sayOf(pin)
  if (say) return say
  if (!pin.goal) return pin.id.startsWith('own-') ? t('A photo of yours') : t('A picture')
  return t('{goal}, picture', { goal: pin.goal.title })
}

/** The ID of a sentence comes from its text, so it keeps its place when others come and go. */
export const wordsId = (text: string) => `words-${[...text].reduce((sum, c) => (sum * 31 + c.codePointAt(0)!) >>> 0, 7).toString(36)}`

/** Everything on the board, mixed in another way for each seed. No photo appears twice while there are others. */
export function pinsFor(goals: Goal[], lines: string[], seed: number, own: string[] = [], taken: string[] = []): Pin[] {
  const next = random(seed)
  const height = () => HEIGHTS[Math.floor(next() * HEIGHTS.length)]!
  const used = new Set(taken)
  const take = (names: string[]) => {
    const all = [...shuffled(names, next), ...shuffled(FILL, next), ...NAMES]
    const name = all.find((n) => !used.has(n)) ?? all[0]!
    used.add(name)
    return { name, src: ready(name) }
  }
  const says = goals.map((goal): Pin => ({ id: `say-${goal.id}`, kind: 'say', height: 1.5, goal, ...(goal.photoVersion ? { src: photoUrl(goal) } : take(ideaFor(goal).photos)) }))
  const others: Pin[] = [
    ...goals.map((goal): Pin => ({ id: `way-${goal.id}`, kind: 'way', height: 0.95, goal })),
    ...[...new Set(lines)].map((text): Pin => ({ id: wordsId(text), kind: 'words', height: 0.8, text })),
  ]
  const photos = goals.map((goal): Pin => ({ id: `photo-${goal.id}`, kind: 'photo', height: height(), goal, ...take(ideaFor(goal).photos) }))
  photos.push(...own.map((id): Pin => ({ id: `own-${id}`, kind: 'photo', height: height(), src: boardPhotoUrl(id) })))
  for (let i = says.length + photos.length; i < LEAST && used.size < NAMES.length; i++) photos.push({ id: `fill-${i}`, kind: 'photo', height: height(), ...take([]) })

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

/** A board as someone arranged it, and what they took off. What is new since then comes first. */
export function arrangedPins(saved: SavedPin[], goals: Goal[], lines: string[], own: string[]): { on: Pin[]; off: Pin[] } {
  const fresh = new Map(pinsFor(goals, lines, 1, own, saved.flatMap((p) => p.photo ?? [])).filter((p) => !p.id.startsWith('fill-')).map((p) => [p.id, p]))
  const on: Pin[] = []
  const off: Pin[] = []
  for (const { id, height, photo, text, off: hidden } of saved) {
    const chosen = photo && NAMES.includes(photo) ? { name: photo, src: ready(photo) } : undefined
    const now = fresh.get(id)
    fresh.delete(id)
    let pin: Pin | undefined
    if (id.startsWith('fill-')) pin = chosen && { id, kind: 'photo', height, ...chosen }
    else if (now) pin = { ...now, height, ...('name' in now ? chosen : {}) }
    if (pin?.kind === 'photo' && text) pin = { ...pin, text }
    if (pin) (hidden ? off : on).push(pin) // a goal or photo that is gone leaves no hole
  }
  return { on: [...fresh.values(), ...on], off }
}

/** What to remember of an arranged board. */
export const toSaved = (on: Pin[], off: Pin[]): SavedPin[] => {
  const one = (pin: Pin): SavedPin => ({ id: pin.id, height: pin.height, ...('name' in pin && pin.name ? { photo: pin.name } : {}), ...(pin.kind === 'photo' && pin.text ? { text: pin.text } : {}) })
  return [...on.map(one), ...off.map((pin) => ({ ...one(pin), off: true }))]
}

export const [LEAST_HEIGHT, MOST_HEIGHT, HEIGHT_STEP] = [0.7, 2.1, 0.2]

export const resized = (pins: Pin[], id: string, by: number): Pin[] =>
  pins.map((p) => (p.id === id ? { ...p, height: Math.min(MOST_HEIGHT, Math.max(LEAST_HEIGHT, Math.round((p.height + by) * 100) / 100)) } : p))

/** Puts a pin in the place of another, which moves on by one, or at the top. */
export const placed = (pins: Pin[], pin: Pin, at?: string): Pin[] => pins.filter((p) => p.id !== pin.id).toSpliced(Math.max(0, pins.findIndex((p) => p.id === at)), 0, pin)

/** Two pins trade places. Each takes the height of its new place, so nothing else moves. */
export function trade(pins: Pin[], a: string, b: string): Pin[] {
  const [i, j] = [pins.findIndex((p) => p.id === a), pins.findIndex((p) => p.id === b)]
  if (i < 0 || j < 0 || i === j) return pins
  return pins.with(i, { ...pins[j]!, height: pins[i]!.height }).with(j, { ...pins[i]!, height: pins[j]!.height })
}

export const YEAR_ON_BOARD = 0.7 // how high the year is, as a part of the width of its column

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
