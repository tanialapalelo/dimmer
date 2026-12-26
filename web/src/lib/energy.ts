import type { Level } from './api'
import { today } from './saved'
import type { Text } from './words'

// The energy of today lasts until midnight, also when the app is closed in between.
const KEY = 'dimmer-energy'

export const LEVELS: { level: Level; label: Text; about: Text }[] = [
  { level: 'low', label: 'Low', about: 'The smallest step. It counts just as much.' },
  { level: 'medium', label: 'Medium', about: 'The step Dimmer planned.' },
  { level: 'full', label: 'High', about: 'The planned step, and a little more.' },
]

export function energyToday(): Level {
  try {
    const [day, level] = (localStorage.getItem(KEY) ?? '').split('|')
    return day === today() ? LEVELS.find((l) => l.level === level)?.level ?? 'medium' : 'medium'
  } catch {
    return 'medium'
  }
}

export function setEnergy(level: Level): void {
  try {
    localStorage.setItem(KEY, `${today()}|${level}`)
  } catch {
    // It still counts until the app is closed.
  }
}
