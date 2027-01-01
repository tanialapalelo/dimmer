import { useState } from 'react'
import { api, messageOf, type Goal, type Level } from '../lib/api'
import { tickOf } from '../lib/units'
import { dateOf } from '../lib/month'
import { once } from '../lib/once'
import { daysAfter } from '../lib/spread'
import { tinted } from '../lib/tinted'
import { countWeek, markOf, nextLine, weekDays } from '../lib/week'
import { locale, t } from '../lib/words'
import { AddAmount } from './AddAmount'
import { Check } from './Icons'

interface Props {
  goals: Goal[]
  now: Date
  level: Level // of today
  colors: Map<string, string>
  disabled: boolean
  reload: () => Promise<void>
  onAmount: (id: string, value: number, day?: string) => void
}

/** Whether an amount is filled in, instead of a tick. */
const fills = (g: Goal) => g.kind === 'number' && !tickOf(g)

/** What a done day most likely is without its tick, until the server says so. */
const usualOn = (g: Goal, date: string) => (g.kind !== 'project' && g.usual.includes(new Date(`${date}T00:00:00`).getDay() || 7) ? 'planned' : 'none')

/** A row for each goal and a column for each day. Today and yesterday can be ticked here. */
export function Week({ goals: all, now, level, colors, disabled, reload, onAmount }: Props) {
  const [saving, setSaving] = useState<string>() // the goal and day that is being saved
  const [before, setBefore] = useState<Record<string, 'planned' | 'none'>>({}) // what a day was before it was ticked here
  const [adding, setAdding] = useState<{ id: string; date: string }>() // a number is typed, not ticked
  const [error, setError] = useState('')
  const today = dateOf(now)
  const yesterday = daysAfter(now, -1)
  const days = weekDays(now)
  const goals = all.filter((g) => (!g.reached && g.perWeek > 0) || days.some((d) => markOf(g, d, now) !== 'none'))
  if (goals.length === 0) return null
  const { done, all: steps } = countWeek(goals, now)
  const forgot = goals.some((g) => g.yesterday && !g.yesterday.done)

  async function run(key: string, work: () => Promise<void>) {
    if (saving || disabled) return
    setSaving(key)
    setError('')
    try {
      await work()
      await reload()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setSaving(undefined)
    }
  }
  const tick = (g: Goal, date: string, on: boolean) => run(g.id + date, () => {
    const mark = markOf(g, date, now)
    if (on && mark !== 'done') setBefore((old) => ({ ...old, [g.id + date]: mark }))
    const day = date === yesterday ? date : undefined
    if (on && tickOf(g) === 'day') return once(g.id + date, (id) => api.addAmount(g.id, id, 1, day))
    return on ? api.markDone(g.id, day ? 'medium' : level, g.next?.id, day) : api.undoDone(g.id, day)
  })
  const nameOf = (date: string, long = true) => new Date(`${date}T00:00:00`).toLocaleDateString(locale(), long ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short' })

  return (
    <section className="week" aria-label={t('This week')}>
      <h2>{t('This week')}</h2>
      <p>{steps > 0 ? t('{done} of {all} done this week', { done, all: steps }) : t('Nothing is planned this week.')}</p>
      {forgot && <p className="soft">{t('Did it yesterday, but forgot to tick? Tap it here.')}</p>}
      <div className="grid" data-days={days.length}>
        <div className="heads" aria-hidden="true">{days.map((d) => <span key={d} data-today={d === today}>{nameOf(d, false)}<b>{Number(d.slice(8))}</b></span>)}</div>
        <ul>
          {goals.map((g) => (
            <li key={g.id} style={tinted(colors.get(g.id))}>
              <b>{g.title}</b>
              {nextLine(g, now, level) && <p>{nextLine(g, now, level)}</p>}
              <div className="cells">
                {days.map((date) => {
                  const mark = markOf(g, date, now)
                  const on = saving === g.id + date && !fills(g) ? mark !== 'done' : mark === 'done'
                  const name = `${g.title}, ${nameOf(date)}`
                  const looks = { 'data-mark': on ? 'done' : mark === 'done' ? before[g.id + date] ?? usualOn(g, date) : mark, 'data-today': date === today }
                  const inside = on ? <Check /> : null
                  const open = !g.reached && (date === today || (date === yesterday && (g.yesterday !== null || g.started <= yesterday)))
                  if (!open) return <span key={date} {...looks}><span className="sr-only">{`${nameOf(date)}: ${mark === 'done' ? t('done') : mark === 'planned' ? t('planned') : t('free')}`}</span>{inside}</span>
                  if (fills(g)) {
                    const shown = adding?.id === g.id && adding.date === date
                    return <button key={date} type="button" {...looks} aria-label={`${name}: ${on ? t('done') : t('Add an amount')}`} aria-expanded={shown} disabled={disabled} onClick={() => setAdding(shown ? undefined : { id: g.id, date })}>{inside ?? <i aria-hidden="true">+</i>}</button>
                  }
                  return <button key={date} type="button" role="checkbox" {...looks} aria-label={name} aria-checked={on} aria-disabled={saving !== undefined} disabled={disabled} onClick={() => void tick(g, date, mark !== 'done')}>{inside}</button>
                })}
              </div>
              {adding?.id === g.id && (
                <ul className="todos">
                  <AddAmount key={adding.date} goal={g} level={adding.date === today ? level : 'medium'} day={adding.date === yesterday ? yesterday : undefined} disabled={disabled} color={colors.get(g.id)} onAdded={(value) => { onAmount(g.id, value, adding.date === yesterday ? yesterday : undefined); setAdding(undefined) }}>
                    {markOf(g, adding.date, now) === 'done' && <button type="button" className="act" disabled={disabled || saving !== undefined} onClick={() => void tick(g, adding.date, false).then(() => setAdding(undefined))}>{t('Take it back')}</button>}
                    <button type="button" className="act" onClick={() => setAdding(undefined)}>{t('Cancel')}</button>
                  </AddAmount>
                </ul>
              )}
            </li>
          ))}
        </ul>
      </div>
      <p className="soft key" aria-hidden="true">
        <span><i className="ring" />{t('planned')}</span><span><Check />{t('done')}</span>
        {goals.some((g) => fills(g) && !g.reached) && <span><b>+</b>{t('Add an amount')}</span>}
      </p>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
