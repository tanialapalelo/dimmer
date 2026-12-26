import type { Goal, Me } from './api'

// The board from the last visit, so the app opens at once and also without a
// connection. The server stays the only place that counts.
// Raise the number when Goal or Me changes, so an old shape is never read.
const KEY = 'dimmer-board-2'

export const today = () => new Date().toDateString()

/** The same goals on a new day: nothing is done yet. */
export const nextDay = (goals: Goal[]) => goals.map((g) => ({ ...g, doneToday: false }))

export function saveBoard(me: Me, goals: Goal[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ date: today(), me, goals }))
  } catch {
    // Storage is full or turned off: the app works, only not offline.
  }
}

export function savedBoard(): { me: Me; goals: Goal[] } | null {
  try {
    const { date, me, goals } = JSON.parse(localStorage.getItem(KEY)!) as { date: string; me: Me; goals: Goal[] }
    if (goals.length === 0) return null
    return { me, goals: date === today() ? goals : nextDay(goals) }
  } catch {
    return null
  }
}

export function forgetBoard(): void {
  try {
    localStorage.removeItem(KEY)
    localStorage.removeItem('dimmer-board-1') // from the first version
  } catch {
    // Nothing could have been saved either.
  }
}
