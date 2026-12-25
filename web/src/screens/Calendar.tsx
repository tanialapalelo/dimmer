import { useEffect, useState } from 'react'
import { api, messageOf, stepCount, type Goal, type History } from '../lib/api'
import { addMonths, dateOf, dayName, daysOf, monthName, monthOf } from '../lib/month'
import { Back, Forward } from './Icons'
import { Thumb } from './Thumb'

const PER_DAY = 4 // more photos than this are too small to recognize

/** A month where every finished step fills its day with the goal's photo. */
export function Calendar({ goals }: { goals: Goal[] }) {
  const now = new Date()
  const [month, setMonth] = useState(() => monthOf(now))
  const [loaded, setLoaded] = useState<History & { month: string }>()
  const [error, setError] = useState('')
  const [tries, setTries] = useState(0)

  // New goals also mean something may have been finished, here or from a notification.
  useEffect(() => {
    let current = true
    api.history(month).then(
      (history) => { if (current) { setLoaded({ ...history, month }); setError('') } },
      (e) => { if (current) setError(messageOf(e)) },
    )
    return () => { current = false }
  }, [month, goals, tries])

  const history = loaded?.month === month ? loaded : undefined
  const finished = new Map<string, Goal[]>()
  let steps = 0
  for (const step of history?.steps ?? []) {
    const goal = goals.find((g) => g.id === step.goalId)
    if (!goal) continue
    finished.set(step.date, [...(finished.get(step.date) ?? []), goal])
    steps++
  }
  const { days, empty } = daysOf(month)
  // Not really disabled, which would take the focus away from someone using a keyboard.
  const canGoBack = history?.earlier === true
  const canGoOn = month < monthOf(now)

  return (
    <section className="calendar" aria-busy={!history && !error}>
      <header>
        <h1 aria-live="polite">{monthName(month)}</h1>
        <button aria-label="Previous month" aria-disabled={!canGoBack} onClick={() => { if (canGoBack) setMonth(addMonths(month, -1)) }}><Back /></button>
        <button aria-label="Next month" aria-disabled={!canGoOn} onClick={() => { if (canGoOn) setMonth(addMonths(month, 1)) }}><Forward /></button>
      </header>
      {!history && error
        ? <div className="notice stack"><p role="alert">{error}</p><button className="secondary" onClick={() => setTries(tries + 1)}>Try again</button></div>
        : <p className="soft">{history ? stepCount(steps) : ' '}</p>}
      <div className="weekdays" aria-hidden="true">{[...'MTWTFSS'].map((d, i) => <span key={i}>{d}</span>)}</div>
      <ol aria-label={monthName(month)}>
        {days.map((day, i) => {
          const done = finished.get(dateOf(day)) ?? []
          return (
            <li key={i} aria-current={dateOf(day) === dateOf(now) ? 'date' : undefined} data-photos={Math.min(done.length, PER_DAY)}
              style={i === 0 ? { gridColumnStart: empty + 1 } : undefined}>
              {done.length === 0 ? i + 1 : <span className="sr-only">{dayName(day)}: {done.map((g) => g.title).join(', ')}</span>}
              {done.slice(0, PER_DAY).map((g) => <Thumb key={g.id} goal={g} />)}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
