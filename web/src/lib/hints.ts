import { useEffect, useState } from 'react'

const KEY = 'dimmer-hints'
const seen = (): string[] => {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((h) => typeof h === 'string') : []
  } catch {
    return []
  }
}

/** Whether a screen shows its hint: only the first time it opens, on this phone. */
export function useHint(screen: string): [boolean, () => void] {
  const [shown, setShown] = useState(() => !seen().includes(screen))
  useEffect(() => {
    if (seen().includes(screen)) return
    try {
      localStorage.setItem(KEY, JSON.stringify([...seen(), screen]))
    } catch {
      // Without storage it comes back, which is no harm.
    }
  }, [screen])
  return [shown, () => setShown(false)]
}
