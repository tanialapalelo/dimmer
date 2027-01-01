import { INDONESIAN } from './indonesian'

export type Language = 'en' | 'id'
export type Text = keyof typeof INDONESIAN

const KEY = 'dimmer-language'
const listeners = new Set<() => void>()

function first(): Language {
  try {
    const kept = localStorage.getItem(KEY)
    if (kept === 'en' || kept === 'id') return kept
  } catch {
    // Not remembered, so the phone's own language decides.
  }
  if (window.location.pathname === '/id') return 'id' // the front page for people who search in Indonesian
  return /^(id|in)\b/i.test(navigator.language) ? 'id' : 'en'
}

let current = first()
document.documentElement.lang = current

export const language = () => current
/** For dates and numbers. */
export const locale = () => (current === 'id' ? 'id-ID' : 'en-GB')

export function setLanguage(next: Language): void {
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // It counts until the app is closed.
  }
  if (next === current) return
  current = next
  document.documentElement.lang = next
  listeners.forEach((tell) => tell())
}

export function onLanguage(tell: () => void): () => void {
  listeners.add(tell)
  return () => listeners.delete(tell)
}

const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (all, name: string) => String(values[name] ?? all))

/** The text in the person's language. Texts are written in English; TypeScript knows which ones have a translation. */
export const t = (text: Text, values: Record<string, string | number> = {}) => fill(current === 'id' ? INDONESIAN[text] : text, values)

/** The same for a text that came from the server. */
export const fromServer = (text: string) => (current === 'id' ? (INDONESIAN as Record<string, string>)[text] ?? text : text)
