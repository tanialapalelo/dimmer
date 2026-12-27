import type { Arranged, Goal, Me, SavedPin, Todo } from './api'
import type { Shape } from './poster'

// The board from the last visit, so the app opens at once and also without a
// connection. The server stays the only place that counts.
// Raise the number when Goal, Todo or Me changes, so an old shape is never read.
const KEY = 'dimmer-board-4'

export const today = () => new Date().toDateString()

interface Kept { me: Me; goals: Goal[]; todos: Todo[]; board: Arranged }

/** The same goals on a new day: nothing is done yet. */
export const nextDay = <T extends Kept>(kept: T): T => ({
  ...kept,
  goals: kept.goals.map((g) => ({ ...g, doneToday: false, doneStep: '' })),
  todos: kept.todos.filter((t) => !t.done),
})

export function saveBoard({ me, goals, todos, board }: Kept): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ date: today(), me, goals, todos, board }))
  } catch {
    // Storage is full or turned off: the app works, only not offline.
  }
}

export function savedBoard(): Kept | null {
  try {
    const { date, ...saved } = JSON.parse(localStorage.getItem(KEY)!) as Omit<Kept, 'board'> & { date: string }
    const kept: Kept = { board: { pins: null, photos: [] }, ...saved } // a board saved before it could be arranged has none
    if (kept.goals.length === 0) return null
    return date === today() ? kept : nextDay(kept)
  } catch {
    return null
  }
}

export function forgetBoard(): void {
  try {
    localStorage.removeItem(KEY)
    localStorage.removeItem(LOOK)
    for (const old of ['dimmer-board-1', 'dimmer-board-2', 'dimmer-board-3', 'dimmer-low', 'dimmer-energy']) localStorage.removeItem(old)
  } catch {
    // Nothing could have been saved either.
  }
}

/** How the picture to share was arranged. It stays on this phone, and has only IDs in it. */
export interface Look {
  shape: Shape
  more: number // columns more or fewer than usual
  year: boolean
  pins?: { at: string; shown: string[]; all: SavedPin[] } // none while it follows the board
}
const LOOK = 'dimmer-picture-1'

export function savedLook(): Look {
  const plain: Look = { shape: 'phone', more: 0, year: true }
  try {
    return { ...plain, ...(JSON.parse(localStorage.getItem(LOOK) ?? '{}') as Partial<Look>) }
  } catch {
    return plain
  }
}

export function saveLook(look: Look): void {
  try {
    localStorage.setItem(LOOK, JSON.stringify(look))
  } catch {
    // It counts until the page is closed.
  }
}

/** A sentence with new words keeps its place on the picture, or stays off it. */
export function renameInLook(from: string, to: string): void {
  const look = savedLook()
  if (!look.pins) return
  const name = (id: string) => (id === from ? to : id)
  saveLook({ ...look, pins: { ...look.pins, shown: look.pins.shown.map(name), all: look.pins.all.map((p) => ({ ...p, id: name(p.id) })) } })
}
