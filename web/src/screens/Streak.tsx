import { useEffect, useState } from 'react'
import { api, stepCount, type Goal, type Streak as Data } from '../lib/api'
import { colorsOf } from '../lib/ideas'
import { dateOf } from '../lib/month'
import { tinted } from '../lib/tinted'
import { OnBreak, TakeBreak } from './Break'
import { Check } from './Icons'
import { locale, t } from '../lib/words'

const weeks = (n: number) => (n === 1 ? t('1 week in a row') : t('{n} weeks in a row', { n }))

/** The streak in weeks, and which days of this one had a step. */
export function Streak({ goals, today, breakUntil, disabled, onChange }: { goals: Goal[]; today: Date; breakUntil: string; disabled: boolean; onChange: () => Promise<void> }) {
  const [data, setData] = useState<Data>()
  // New goals also mean a step was finished or taken back.
  useEffect(() => {
    let current = true
    api.streak().then((d) => { if (current) setData(d) }, () => {}) // without a connection the days below still tell
    return () => { current = false }
  }, [goals])

  const onBreak = breakUntil >= dateOf(today) // both like "2027-01-05"
  const colors = colorsOf(goals)
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7))
  const days = Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i))
  const doneOn = (date: string) => goals.filter((g) => (date === dateOf(today) ? g.doneToday : g.week.some((d) => d.done && d.date === date)))
  // What can still be done this week: every goal once a day.
  const active = goals.filter((g) => !g.reached)
  const possible = active.filter((g) => !g.doneToday).length + active.length * days.filter((d) => dateOf(d) > dateOf(today)).length
  return (
    <section className="streak" aria-label={t('Streak')}>
      <h2>{!data ? t('Your streak') : data.weeks > 0 ? weeks(data.weeks) : data.past.length > 0 ? t('A new start') : t('Your first week')}</h2>
      <p className="soft" aria-live="polite">{!data ? ' ' : data.kept ? t('This week is safe.') : onBreak ? t('It waits until your break is over.') : data.toGo > possible ? t('This one can be a quiet week. Every step still counts.') : data.toGo === 1 ? t('1 more step keeps this week.') : t('{n} more steps keep this week.', { n: data.toGo })}</p>
      <ol>
        {days.map((day) => {
          const done = doneOn(dateOf(day))
          return (
            <li key={day.getDay()} aria-current={dateOf(day) === dateOf(today) ? 'date' : undefined}>
              <span aria-hidden="true">{day.toLocaleDateString(locale(), { weekday: 'narrow' })}</span>
              <span className="sr-only">{day.toLocaleDateString(locale(), { weekday: 'long' })}: {stepCount(done.length)}</span>
              <i data-done={done.length > 0} style={tinted(done[0] && colors.get(done[0].id))}>{done.length > 0 && <Check />}</i>
            </li>
          )
        })}
      </ol>
      {data && data.past.length > 0 && (
        <div className="chain" role="img" aria-label={t('{kept} of the {all} weeks before this one were kept', { kept: data.past.filter((week) => week === 'kept').length, all: data.past.length })}>
          {data.past.map((week, i) => <i key={i} data-kept={week === 'kept'} data-off={week === 'off'} />)}
          <i data-kept={data.kept} data-now />
        </div>
      )}
      <p className="soft">{t("Half of the week's plan is enough, and low energy steps count. One quiet week a month is fine.")}</p>
      {onBreak ? <OnBreak until={breakUntil} disabled={disabled} onChange={onChange} /> : <TakeBreak disabled={disabled} onChange={onChange} />}
    </section>
  )
}
