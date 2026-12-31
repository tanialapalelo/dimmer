import { useRef, useState } from 'react'
import { api, messageOf, type Goal } from '../lib/api'
import { amount } from '../lib/progress'
import { t } from '../lib/words'

/** For a goal that is ticked by the day, like reading: the number goes up when something is finished. */
export function AddOne({ goal, disabled, onAdded }: { goal: Goal; disabled: boolean; onAdded: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const key = useRef(crypto.randomUUID()) // the same for every try, so it never counts twice
  async function add() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await api.addAmount(goal.id, key.current, 1)
      key.current = crypto.randomUUID()
      onAdded()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }
  const label = /^(books|buku)$/i.test(goal.unit) ? t('I finished a book') : t('Add {amount}', { amount: amount(1, goal.unit) })
  return <><button type="button" className="act" aria-label={`${label}: ${goal.title}`} disabled={busy || disabled} onClick={() => void add()}>{label}</button>{error && <p role="alert">{error}</p>}</>
}
