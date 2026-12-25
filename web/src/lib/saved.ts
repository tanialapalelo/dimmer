import type { Goal, Me } from './api'

// The board from the last visit, so the app opens at once and also without a
// connection. The server stays the only place that counts.
const KEY = 'dimmer-board'

const today = () => new Date().toDateString()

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
    return { me, goals: date === today() ? goals : goals.map((g) => ({ ...g, doneToday: false })) }
  } catch {
    return null
  }
}

export function forgetBoard(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing could have been saved either.
  }
}
