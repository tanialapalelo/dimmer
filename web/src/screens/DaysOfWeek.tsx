import { stepCount, type Goal } from '../lib/api'
import { dateOf } from '../lib/month'
import { daysAfter } from '../lib/spread'
import { locale, t } from '../lib/words'
import { Past } from './Past'
import { Entries } from './ThatDay'

/** Seven days, each with everything that was done on it. */
export function DaysOfWeek({ goals, from, to }: { goals: Goal[]; from: string; to: string }) {
  const start = new Date(`${from}T00:00:00`)
  const days = Array.from({ length: 7 }, (_, i) => daysAfter(start, i))
  const today = dateOf(new Date())
  return (
    <Past goals={goals} months={[...new Set([from.slice(0, 7), to.slice(0, 7)])]} from={from} to={to} look="seven-days" title={t('Day by day')} about={(_, steps) => stepCount(steps)}>
      {(done) => (
        <ol>
          {days.map((date) => {
            const day = new Date(`${date}T00:00:00`)
            const list = done.get(date) ?? []
            return (
              <li key={date} aria-current={date === today ? 'date' : undefined} data-later={date > today || undefined}>
                <h3>{day.toLocaleDateString(locale(), { weekday: 'long' })} <span>{day.toLocaleDateString(locale(), { day: 'numeric', month: 'short' })}</span></h3>
                {list.length > 0
                  ? <Entries goals={goals} list={list} />
                  : <p className="soft">{date > today ? t('still to come') : date === today ? t('Nothing yet') : t('No steps')}</p>}
              </li>
            )
          })}
        </ol>
      )}
    </Past>
  )
}
