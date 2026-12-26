import { useSyncExternalStore } from 'react'

const WIDTHS = [560, 850, 1150, 1500] // each one makes room for one more column
const queries = () => (typeof window.matchMedia === 'function' ? WIDTHS.map((w) => window.matchMedia(`(min-width: ${w}px)`)) : [])

function subscribe(changed: () => void) {
  const all = queries()
  all.forEach((q) => q.addEventListener('change', changed))
  return () => all.forEach((q) => q.removeEventListener('change', changed))
}

/** How many columns of pictures fit: two on a phone, up to six on a big screen. */
export const useColumns = () => useSyncExternalStore(subscribe, () => 2 + queries().filter((q) => q.matches).length)
