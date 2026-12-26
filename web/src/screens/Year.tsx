import { useEffect, useState } from 'react'
import { api, messageOf, type Goal, type History } from '../lib/api'
import { colorsOf } from '../lib/ideas'
import { dateOf, dayName, daysOf } from '../lib/month'
import { locale, t } from '../lib/words'

const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))

/** A whole year on one screen: each day gets the color of the goal that got a step. */
export function Year({ goals, year }: { goals: Goal[]; year: string }) {
  const [loaded, setLoaded] = useState<History & { year: string }>()
  const [error, setError] = useState('')
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let current = true
    api.history(year).then(
      (history) => { if (current) { setLoaded({ ...history, year }); setError('') } },
      (e) => { if (current) setError(messageOf(e)) },
    )
    return () => { current = false }
  }, [year, goals, tries])

  const history = loaded?.year === year ? loaded : undefined
  const colors = colorsOf(goals)
  const done = new Map<string, Goal[]>()
  for (const { goalId, date } of history?.steps ?? []) {
    const goal = goals.find((g) => g.id === goalId)
    if (goal) done.set(date, [...(done.get(date) ?? []), goal])
  }
  const seen = goals.filter((g) => [...done.values()].some((list) => list.includes(g)))
  const today = dateOf(new Date())
  return (
    <section className="year-days" aria-busy={!history && !error} aria-label={t('The days of {year}', { year })}>
      <h2>{t('{year}, day by day', { year })}</h2>
      {!history && error
        ? <div className="notice stack"><p role="alert">{error}</p><button className="secondary" onClick={() => setTries(tries + 1)}>{t('Try again')}</button></div>
        : <p className="soft">{history ? done.size === 1 ? t('1 day with a step') : t('{n} days with a step', { n: done.size }) : ' '}</p>}
      <ol>
        {MONTHS.map((month) => {
          const { days } = daysOf(`${year}-${month}`)
          const active = days.filter((d) => done.has(dateOf(d)))
          return (
            <li key={month}>
              <span>{days[0]!.toLocaleDateString(locale(), { month: 'short' })}</span>
              <div role="img" aria-label={active.length ? active.map((d) => `${dayName(d)}: ${done.get(dateOf(d))!.map((g) => g.title).join(', ')}`).join('. ') : t('No steps')}>
                {days.map((d) => {
                  const list = done.get(dateOf(d)) ?? []
                  return <i key={d.getDate()} data-now={dateOf(d) === today || undefined} style={list.length ? { backgroundColor: list.length > 1 ? 'var(--cream)' : `color-mix(in srgb, ${colors.get(list[0]!.id)} 72%, white)` } : undefined} />
                })}
              </div>
            </li>
          )
        })}
      </ol>
      {seen.length > 0 && (
        <ul className="legend">
          {seen.map((g) => <li key={g.id}><i style={{ backgroundColor: `color-mix(in srgb, ${colors.get(g.id)} 72%, white)` }} />{g.title}</li>)}
          {[...done.values()].some((list) => list.length > 1) && <li><i style={{ backgroundColor: 'var(--cream)' }} />{t('More than one')}</li>}
        </ul>
      )}
    </section>
  )
}
