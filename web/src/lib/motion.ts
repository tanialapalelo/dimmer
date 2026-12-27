import { flushSync } from 'react-dom'

/** Changes the screen, and lets the browser move from the old one to the new one where it can. */
export function move(change: () => void): void {
  if (!document.startViewTransition || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return change()
  const moving = document.startViewTransition(() => flushSync(change))
  // A newer one, or turning the phone, may cut it short. The change itself is made anyway.
  for (const part of [moving.ready, moving.finished]) part?.catch(() => {})
}
