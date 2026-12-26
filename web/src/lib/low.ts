import { today } from './saved'

// A low day lasts until midnight, also when the app is closed in between.
const KEY = 'dimmer-low'

export function isLowDay(): boolean {
  try {
    return localStorage.getItem(KEY) === today()
  } catch {
    return false
  }
}

export function setLowDay(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, today())
    else localStorage.removeItem(KEY)
  } catch {
    // It still counts until the app is closed.
  }
}
