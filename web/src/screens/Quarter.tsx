import { stepCount, type Goal } from '../lib/api'
import { colorsOf } from '../lib/ideas'
import { dateOf } from '../lib/month'
import { shortDate } from '../lib/progress'
import { daysAfter } from '../lib/spread'
import { tinted } from '../lib/tinted'
import { locale, t } from '../lib/words'
import { Past } from './Past'

/** The weeks from Monday to Sunday that touch a period. */
function weeksOf(from: string, to: string): string[] {
  const first = new Date(`${from}T00:00:00`)
  let monday = daysAfter(first, -((first.getDay() + 6) % 7))
  const weeks: string[] = []
  for (; monday <= to; monday = daysAfter(new Date(`${monday}T00:00:00`), 7)) weeks.push(monday)
  return weeks
}

/** A row for each goal and a box for each week, with how many days it got a step. */
export function Quarter({ goals, from, to }: { goals: Goal[]; from: string; to: string }) {
  const weeks = weeksOf(from, to)
  const colors = colorsOf(goals)
  const today = dateOf(new Date())
  const endOf = (monday: string) => daysAfter(new Date(`${monday}T00:00:00`), 6)
  // A month stands above the week its first day is in.
  const months = [0, 1, 2].map((n) => {
    const first = new Date(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1 + n, 1)
    return { name: first.toLocaleDateString(locale(), { month: 'short' }), at: weeks.findIndex((w) => endOf(w) >= dateOf(first)) + 1 }
  })
  const columns = { gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }
  return (
    <Past goals={goals} months={[from.slice(0, 4)]} from={from} to={to} look="quarter" title={t('Week by week')} about={(_, steps) => `${stepCount(steps)}. ${t('Each box is a week, with how many steps you did in it.')}`}>
      {(done) => {
        const count = (g: Goal, monday: string) => [...done].filter(([date, list]) => date >= monday && date <= endOf(monday) && list.includes(g)).length
        return (
          <>
            <div className="months" aria-hidden="true" style={columns}>{months.map((m) => <span key={m.name} style={{ gridColumnStart: m.at }}>{m.name}</span>)}</div>
            <ul>
              {goals.filter((g) => !g.reached || weeks.some((w) => count(g, w))).map((g) => {
                const counts = weeks.map((w) => count(g, w))
                return (
                  <li key={g.id} style={tinted(colors.get(g.id))}>
                    <h3>{g.title}</h3>
                    <div role="img" style={columns} aria-label={counts.some(Boolean) ? weeks.flatMap((w, i) => (counts[i] ? [`${shortDate(w)}: ${stepCount(counts[i])}`] : [])).join(', ') : t('No steps')}>
                      {weeks.map((w, i) => <i key={w} data-now={(w <= today && today <= endOf(w)) || undefined} style={counts[i] ? { backgroundColor: `rgb(251 238 221 / ${0.45 + 0.55 * (counts[i] / 7)})` } : undefined}>{counts[i] || ''}</i>)}
                    </div>
                  </li>
                )
              })}
            </ul>
          </>
        )
      }}
    </Past>
  )
}
