import type { Goal } from './api'
import { photoUrl } from './api'
import { ideaFor } from './ideas'

const files = import.meta.glob<string>('../photos/*.webp', { eager: true, import: 'default', query: '?url' })
const NAMES = Object.keys(files).map((path) => path.slice('../photos/'.length, -'.webp'.length))

/** The address of a ready-made photo. */
export const ready = (name: string) => files[`../photos/${name}.webp`]!

/** Five pictures for each goal: its own photo in the second place, the rest ready-made. */
export function picturesOf(goals: Goal[]): Map<string, string[]> {
  const seen = new Map<string, number>()
  return new Map(goals.map((goal) => {
    const { photos } = ideaFor(goal.title)
    // Two goals about the same thing start with different pictures.
    const turn = seen.get(photos[0]!) ?? 0
    seen.set(photos[0]!, turn + 1)
    const five = photos.map((_, i) => ready(photos[(i + turn) % photos.length]!))
    if (goal.photoVersion) five[1] = photoUrl(goal)
    return [goal.id, five]
  }))
}

/** The one picture that stands for a goal where there is room for one. */
export const pictureOf = (goal: Goal, pictures: Map<string, string[]>) =>
  goal.photoVersion ? photoUrl(goal) : pictures.get(goal.id)?.[0] ?? ready('dusk')

// Words are easy to read on these, so they lie under the sentences.
const DARK = ['sun', 'gym', 'page', 'bw', 'night', 'window', 'rose', 'dusk', 'shelf', 'lift', 'lily']
const FILL = ['peony', 'desk', 'satin', 'bouquet', 'latte', 'arch', 'view', 'roses', 'bed', 'salad', 'cocoa', 'wing', 'shoes', 'cove']

/** Which picture goes on each place of the board. dark says which places lie under words. */
export function fillBoard(goals: Goal[], dark: boolean[]): string[] {
  const wanted = [0, 1, 2, 3, 4].flatMap((i) => goals.map((g) => ideaFor(g.title).photos[i]!))
  const best = [...new Set([...wanted, ...FILL, ...NAMES])]
  const shadows = [...new Set([...DARK.filter((n) => wanted.includes(n)), ...DARK])].slice(0, dark.filter(Boolean).length)
  const lights = best.filter((n) => !shadows.includes(n)).map(ready)
  // One's own photos are spread out between the ready-made ones.
  goals.filter((g) => g.photoVersion).slice(0, 6).forEach((g, i) => lights.splice([2, 9, 14, 6, 12, 4][i]!, 0, photoUrl(g)))
  let light = 0
  return dark.map((d) => (d ? ready(shadows.shift()!) : lights[light++ % lights.length]!))
}
