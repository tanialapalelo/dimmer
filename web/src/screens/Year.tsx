import type { Goal } from '../lib/api'
import { colorsOf } from '../lib/ideas'
import { dateOf, dayName, daysOf } from '../lib/month'
import { locale, t } from '../lib/words'
import { Past } from './Past'

const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))

/** A whole year on one screen: each day gets the colors of all goals that got a step. */
export function Year({ goals, year }: { goals: Goal[]; year: string }) {
  const colors = colorsOf(goals)
  const light = (g: Goal) => `color-mix(in srgb, ${colors.get(g.id)} 72%, white)`
  const stripes = (list: Goal[]) => `linear-gradient(${list.map((g, i) => `${light(g)} ${(i / list.length) * 100}% ${((i + 1) / list.length) * 100}%`).join(', ')})`
  const today = dateOf(new Date())
  return (
    <Past goals={goals} months={[year]} from={`${year}-01-01`} to={`${year}-12-31`} look="year-days" title={t('{year}, day by day', { year })} label={t('The days of {year}', { year })}
      about={(done) => (done.size === 1 ? t('1 day with a step') : t('{n} days with a step', { n: done.size }))}>
      {(done) => {
        const seen = goals.filter((g) => [...done.values()].some((list) => list.includes(g)))
        return (
          <>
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
                        return <i key={d.getDate()} data-now={dateOf(d) === today || undefined} style={list.length ? { background: stripes(list) } : undefined} />
                      })}
                    </div>
                  </li>
                )
              })}
            </ol>
            {seen.length > 0 && <ul className="legend">{seen.map((g) => <li key={g.id}><i style={{ backgroundColor: light(g) }} />{g.title}</li>)}</ul>}
          </>
        )
      }}
    </Past>
  )
}
