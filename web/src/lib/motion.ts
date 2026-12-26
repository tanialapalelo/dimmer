import { flushSync } from 'react-dom'

/** Changes the screen, and lets the browser move from the old one to the new one where it can. */
export function move(change: () => void): void {
  if (!document.startViewTransition || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return change()
  document.startViewTransition(() => flushSync(change)).finished.catch(() => {}) // a newer one may cut it short
}
