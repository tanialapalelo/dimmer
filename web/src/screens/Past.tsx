import { useEffect, useState, type ReactNode } from 'react'
import { api, messageOf, type Goal, type History } from '../lib/api'
import { amount } from '../lib/progress'
import { t } from '../lib/words'

/** A goal that got a step on a day, with what was done if Dimmer knows it. */
export interface Entry { goal: Goal; what: string }
/** What was done on each day, "2027-01-05". */
export type Done = Map<string, Entry[]>

interface Props {
  goals: Goal[]
  months: string[] // to load, each like "2027-01", or "2027" for a year
  from: string
  to: string
  look: string
  title: string
  label?: string
  about: (done: Done, steps: number) => string
  children: (done: Done) => ReactNode
}

/** What was done in a period. How it looks is up to each period. */
export function Past({ goals, months, from, to, look, title, label, about, children }: Props) {
  const key = months.join(' ')
  const [loaded, setLoaded] = useState<{ key: string; steps: History['steps'] }>()
  const [error, setError] = useState('')
  const [tries, setTries] = useState(0)

  // New goals also mean something may have been finished, here or from a notification.
  useEffect(() => {
    let current = true
    Promise.all(key.split(' ').map((month) => api.history(month))).then(
      (all) => { if (current) { setLoaded({ key, steps: all.flatMap((h) => h.steps) }); setError('') } },
      (e) => { if (current) setError(messageOf(e)) },
    )
    return () => { current = false }
  }, [key, goals, tries])

  const ready = loaded?.key === key
  const done: Done = new Map()
  let steps = 0
  for (const { goalId, date, did = [], added } of ready ? loaded.steps : []) {
    const goal = goals.find((g) => g.id === goalId)
    if (!goal || date < from || date > to) continue
    done.set(date, [...(done.get(date) ?? []), { goal, what: did.join(', ') || (added ? `+${amount(added, goal.unit)}` : '') }])
    steps += Math.max(1, did.length)
  }
  return (
    <section className={look} aria-busy={!ready && !error} aria-label={label}>
      <h2>{title}</h2>
      {!ready && error
        ? <div className="notice stack"><p role="alert">{error}</p><button className="secondary" onClick={() => setTries(tries + 1)}>{t('Try again')}</button></div>
        : <p className="soft">{ready ? about(done, steps) : ' '}</p>}
      {children(done)}
    </section>
  )
}
