import { useState } from 'react'
import { dayCount, type Goal } from '../lib/api'
import { colorsOf } from '../lib/ideas'
import { dateOf, dayName, daysOf, monthName } from '../lib/month'
import { locale, t } from '../lib/words'
import { Past } from './Past'
import { ThatDay } from './ThatDay'

const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))
const MOST = 4 // goals on a day; more get no brighter

/** Twelve small months. A day is brighter with more goals; one goal alone shows in its own color. */
export function Year({ goals, year, onMonth }: { goals: Goal[]; year: string; onMonth: (day: string) => void }) {
  const [open, setOpen] = useState('')
  const [only, setOnly] = useState('')
  const colors = colorsOf(goals)
  const light = (g: Goal) => `color-mix(in srgb, ${colors.get(g.id)} 60%, white)`
  const today = dateOf(new Date())
  return (
    <Past goals={goals} months={[year]} from={`${year}-01-01`} to={`${year}-12-31`} look="year-days" title={t('{year}, day by day', { year })} label={t('The days of {year}', { year })}
      about={(done) => (done.size === 1 ? t('1 day with a step') : t('{n} days with a step', { n: done.size })) + (done.size ? `. ${t('Tap a day to see all of it.')}` : '')}>
      {(done) => {
        const count = (g: Goal) => [...done.values()].filter((list) => list.some((e) => e.goal === g)).length
        const seen = goals.filter(count)
        const picked = seen.find((g) => g.id === only)
        const shown = done.get(open)
        return (
          <>
            {seen.length > 1 && (
              <div className="only" role="group" aria-label={t('Show')}>
                <button type="button" className="word" aria-pressed={!picked} onClick={() => setOnly('')}>{t('All goals')}</button>
                {seen.map((g) => <button key={g.id} type="button" className="word" aria-pressed={picked === g} onClick={() => setOnly(g.id)}><i style={{ backgroundColor: light(g) }} />{g.title} <small>{dayCount(count(g))}</small></button>)}
              </div>
            )}
            {!picked && seen.length > 0 && <p className="scale soft">{t('Goals on a day')} {[1, 2, 3, MOST].map((n) => <span key={n}><i data-many={n} />{n === MOST ? `${n}+` : n}</span>)}</p>}
            <ol>
              {MONTHS.map((number) => {
                const month = `${year}-${number}`
                const { days, empty } = daysOf(month)
                const name = days[0]!.toLocaleDateString(locale(), { month: 'long' })
                const any = [...done.keys()].some((date) => date.startsWith(month))
                return [
                  <li key={month}>
                    <h3>{any ? <button type="button" aria-label={t('Open {month}', { month: monthName(month) })} onClick={() => onMonth(`${month}-01`)}>{name}</button> : name}</h3>
                    <div>
                      {days.map((d, i) => {
                        const date = dateOf(d)
                        const list = (done.get(date) ?? []).filter((e) => !picked || e.goal === picked)
                        const place = i === 0 ? { gridColumnStart: empty + 1 } : undefined
                        const now = date === today || undefined
                        if (!list.length) return <i key={date} data-now={now} style={place}>{i + 1}</i>
                        const titles = list.map((e) => e.goal.title)
                        return (
                          <button key={date} type="button" data-now={now} data-side={(empty + i) % 7 < 2 ? 'left' : (empty + i) % 7 > 4 ? 'right' : undefined} data-many={picked ? undefined : Math.min(list.length, MOST)} style={picked ? { ...place, backgroundColor: light(picked) } : place}
                            aria-label={`${dayName(d)}: ${titles.join(', ')}`} aria-expanded={open === date} onClick={() => setOpen(open === date ? '' : date)}>
                            {i + 1}
                            <span className="peek" aria-hidden="true"><b>{dayName(d)}</b>{titles.map((title, n) => <span key={n}>{title}</span>)}</span>
                          </button>
                        )
                      })}
                    </div>
                  </li>,
                  shown && open.startsWith(month) && <li key="that-day" className="under"><ThatDay goals={goals} date={open} list={shown} /></li>,
                ]
              })}
            </ol>
          </>
        )
      }}
    </Past>
  )
}
