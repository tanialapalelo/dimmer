import { useSyncExternalStore } from 'react'

/**
 * How Dimmer can get on the home screen: 'ready' when the browser lets us ask,
 * 'iphone' and 'manual' when only the browser's own menu can do it.
 */
export type InstallState = 'installed' | 'ready' | 'iphone' | 'manual'

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>
}

let prompt: InstallPrompt | null = null
let installed = false
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((listener) => listener())

/** Call once at start: the browser offers its prompt early, and only once. */
export function watchInstall(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault() // we ask at a better moment
    prompt = event as InstallPrompt
    changed()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    changed()
  })
}

function state(): InstallState {
  const { userAgent, maxTouchPoints } = navigator
  if (installed || window.matchMedia('(display-mode: standalone)').matches || 'standalone' in navigator && navigator.standalone) return 'installed'
  if (prompt) return 'ready'
  // iPads say they are Macs, but no Mac has a touch screen.
  if (/iPhone|iPad|iPod/.test(userAgent) || (userAgent.includes('Macintosh') && maxTouchPoints > 1)) return 'iphone'
  return 'manual'
}

export function useInstall(): InstallState {
  return useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, state)
}

/** Shows the browser's own install question. Call it from a tap. */
export async function askToInstall(): Promise<void> {
  const asking = prompt
  prompt = null // a prompt works only once; the browser sends a new one if needed
  try {
    await asking?.prompt()
  } finally {
    changed()
  }
}
