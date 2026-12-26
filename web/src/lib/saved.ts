import type { Arranged, Goal, Me, Todo } from './api'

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
    for (const old of ['dimmer-board-1', 'dimmer-board-2', 'dimmer-board-3', 'dimmer-low', 'dimmer-energy']) localStorage.removeItem(old)
  } catch {
    // Nothing could have been saved either.
  }
}
