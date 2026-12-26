import type { Goal } from './api'
import { photoUrl } from './api'
import { ideaFor } from './ideas'

const files = import.meta.glob<string>('../photos/*.webp', { eager: true, import: 'default', query: '?url' }) // 800 wide
const smalls = import.meta.glob<string>('../photos/small/*.webp', { eager: true, import: 'default', query: '?url' }) // 480 wide
export const NAMES = Object.keys(files).map((path) => path.slice('../photos/'.length, -'.webp'.length))
export const FILL = ['peony', 'desk', 'satin', 'bouquet', 'latte', 'arch', 'view', 'roses', 'bed', 'salad', 'cocoa', 'wing', 'shoes', 'cove']

const sets = new Map(NAMES.map((name) => [files[`../photos/${name}.webp`]!, `${smalls[`../photos/small/${name}.webp`]!} 480w, ${files[`../photos/${name}.webp`]!} 800w`]))

/** The address of a ready-made photo. */
export const ready = (name: string) => files[`../photos/${name}.webp`]!

/** The sizes a ready-made photo comes in, so a phone never loads more than it shows. */
export const sizesOf = (src: string) => sets.get(src)

/** Five pictures for each goal: its own photo in the second place, the rest ready-made. */
export function picturesOf(goals: Goal[]): Map<string, string[]> {
  const seen = new Map<string, number>()
  return new Map(goals.map((goal) => {
    const { photos } = ideaFor(goal)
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
