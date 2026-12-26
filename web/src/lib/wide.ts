import { useSyncExternalStore } from 'react'

const query = () => window.matchMedia?.('(min-width: 800px) and (min-aspect-ratio: 1)')

function subscribe(changed: () => void) {
  const q = query()
  q?.addEventListener('change', changed)
  return () => q?.removeEventListener('change', changed)
}

/** Whether the board is wider than tall, like on a computer. */
export const useWide = () => useSyncExternalStore(subscribe, () => query()?.matches ?? false)
