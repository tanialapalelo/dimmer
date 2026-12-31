import { useEffect, useState, type FormEvent } from 'react'
import { api, messageOf, stepCount, type CheckIn, type Goal, type GoalReview, type Period, type Review as Data } from '../lib/api'
import { dateOf } from '../lib/month'
import { colorsOf } from '../lib/ideas'
import { tinted } from '../lib/tinted'
import { pictureOf, picturesOf } from '../lib/photos'
import { amount, asksCheckIn, checkInDue, lastSunday, readNumber, shortDate } from '../lib/progress'
import { Banner } from './Banner'
import { Calendar } from './Calendar'
import { Photo } from './Photo'
import { Year } from './Year'
import { Switch } from './Switch'
import { Back, Forward } from './Icons'
import { t } from '../lib/words'

const PERIODS = [['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter'], ['year', 'Year']] as const
const VERDICTS = { reached: 'Reached', closer: 'Closer', going: 'Kept going', still: 'Standing still', further: 'Further away', unknown: 'Not checked yet' } as const

function nextTo(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return dateOf(new Date(y!, m! - 1, d! + days))
}

/** The week around New Year ends in a year that has no steps yet. */
function yearOf(to?: string): string {
  const today = dateOf(new Date())
  return (to && to < today ? to : today).slice(0, 4)
}

/** Looks back: is each goal closer or further, and did the important ones come first? */
export function Review({ goals, reload, onSwitch, onEdit }: { goals: Goal[]; reload: () => Promise<void>; onSwitch: (to: 'plan' | 'progress') => void; onEdit: (id: string) => void }) {
  const [period, setPeriod] = useState<Period>('week')
  const [at, setAt] = useState('') // a day in an earlier period; empty is now
  const [loaded, setLoaded] = useState<{ key: string; data: Data }>()
  const [error, setError] = useState('')
  const [tries, setTries] = useState(0)
  const [checking, setChecking] = useState(() => checkInDue(goals))
  const key = `${period} ${at}`

  // New goals also mean a step or a check-in may have changed.
  useEffect(() => {
    let current = true
    api.review(period, at).then(
      (data) => { if (current) { setLoaded({ key: `${period} ${at}`, data }); setError('') } },
      (e) => { if (current) setError(messageOf(e)) },
    )
    return () => { current = false }
  }, [period, at, goals, tries])

  const data = loaded?.key === key ? loaded.data : undefined
  // Going forward again also ends in the current period.
  const isCurrent = at === '' || (data !== undefined && data.to >= dateOf(new Date()))
  const nameOf = (id: string) => goals.find((g) => g.id === id)?.title ?? ''
  const count = (verdict: GoalReview['verdict']) => data?.goals.filter((g) => g.verdict === verdict).length ?? 0
  const summary = ([[count('reached'), 'reached'], [count('closer'), 'closer'], [count('going'), 'kept going'], [count('still'), 'standing still'], [count('further'), 'further away']] as const).filter(([n]) => n).map(([n, word]) => `${n} ${t(word)}`).join(', ')
  const pictures = picturesOf(goals)
  const colors = colorsOf(goals)
  const asked = goals.filter(asksCheckIn)

  return (
    <>
    <Banner of="review">
      <h1 aria-live="polite">{data ? t('{from} to {to}', { from: shortDate(data.from), to: shortDate(data.to) }) : ' '}</h1>
      <p>{data ? summary || t('Nothing to compare yet') : ' '}</p>
    </Banner>
    <div className="review" aria-busy={!data && !error}>
      <Switch on="progress" onChange={onSwitch} />
      <div className="periods">
        <button className="arrow" aria-label={t(`Previous ${period}`)} aria-disabled={!data?.earlier} onClick={() => { if (data?.earlier) setAt(nextTo(data.from, -1)) }}><Back /></button>
        <div className="row" role="group" aria-label={t('Look back on')}>
        {PERIODS.map(([p, name]) => <button key={p} className="word" aria-pressed={p === period} onClick={() => { setPeriod(p); setAt('') }}>{t(name)}</button>)}
        </div>
        <button className="arrow" aria-label={t(`Next ${period}`)} aria-disabled={!data?.later} onClick={() => { if (data?.later) setAt(nextTo(data.to, 1)) }}><Forward /></button>
      </div>
      {error && <div className="notice stack"><p role="alert">{error}</p><button className="secondary" onClick={() => setTries(tries + 1)}>{t('Try again')}</button></div>}

      {asked.length > 0 && isCurrent && (checking
        ? <CheckInForm goals={asked} onSaved={async (day) => { await reload(); setChecking(false); if (day && period === 'week') setAt(day) }} />
        : <button className="secondary" onClick={() => setChecking(true)}>{t('Check in')}</button>)}

      {data?.advice && (
        <section className="notice stack" aria-label={t('Priorities')}>
          <p>{t('{first} matters more to you than {other}, but got less of its plan. A smaller step may help it come first.', { first: nameOf(data.advice.goalId), other: nameOf(data.advice.otherId) })}</p>
          <button className="secondary" onClick={() => onEdit(data.advice!.goalId)}>{t('Make its steps smaller')}</button>
        </section>
      )}
      {data && (
        <ol className="verdicts" aria-label={t('Goals by priority')}>
          {data.goals.map((r) => {
            const goal = goals.find((g) => g.id === r.goalId)
            return goal && <Verdict key={r.goalId} goal={goal} review={r} picture={pictureOf(goal, pictures)} color={colors.get(goal.id)} period={period} />
          })}
        </ol>
      )}
      {data && data.notes.length > 0 && (
        <section className="moments" aria-label={t('What you wrote')}>
          <h2>{t('What you wrote')}</h2>
          <ul>
            {data.notes.map((n) => <li key={n.date + n.goalId} style={tinted(colors.get(n.goalId))}><q>{n.note}</q><small>{nameOf(n.goalId)}, {shortDate(n.date)}</small></li>)}
          </ul>
        </section>
      )}
      {period === 'month'
        ? <Calendar goals={goals} month={data?.from.slice(0, 7)} />
        : <Year goals={goals} year={yearOf(data?.to)} />}
    </div>
    </>
  )
}

function Verdict({ goal, review: r, picture, color, period }: { goal: Goal; review: GoalReview; picture: string; color?: string; period: Period }) {
  const at = (n: number) => `${Math.min(1, Math.max(0, n)) * 100}%`
  const facts: string[] = []
  if (goal.target !== null && r.value !== null) {
    const change = r.change ? `, ${r.change > 0 ? '+' : '−'}${amount(Math.abs(r.change), goal.unit)} ${t(`this ${period}`)}` : ''
    facts.push(t('{now} of {target}', { now: amount(r.value, goal.unit), target: amount(goal.target, goal.unit) }) + change)
  } else if (r.before !== null && r.after !== null) {
    facts.push(t('{after}% of the pieces done, from {before}%', { after: Math.round(r.after * 100), before: Math.round(r.before * 100) }))
  }
  if (r.pace === 'behind' && r.expected !== null) {
    const even = goal.target !== null && goal.start !== null ? amount(goal.start + (goal.target - goal.start) * r.expected, goal.unit) : `${Math.round(r.expected * 100)}%`
    facts.push(t('Behind: an even pace would be at {even}', { even }))
  } else if (r.pace) {
    facts.push(r.pace === 'ahead' ? t('Ahead of an even pace') : t('On pace'))
  }
  facts.push(r.planned ? t('{done} of {steps}', { done: r.done, steps: stepCount(r.planned) }) : t('{steps}, and it rests', { steps: stepCount(r.done) }))
  return (
    <li data-verdict={r.verdict} style={tinted(color)}>
      <Photo src={picture} width="34vw" />
      <div>
        <h2>{goal.title}</h2>
        <p className="verdict">{t(VERDICTS[r.verdict])}</p>
        {r.before !== null && r.after !== null && (
          <div className="line" aria-hidden="true">
            <i className="walked" style={{ width: at(Math.min(r.before, r.after)) }} />
            <i className="moved" style={{ left: at(Math.min(r.before, r.after)), width: `calc(${at(Math.max(r.before, r.after))} - ${at(Math.min(r.before, r.after))})` }} />
            {r.expected !== null && <i className="even" style={{ left: at(r.expected) }} />}
            <i className="dot" style={{ left: at(r.after) }} />
          </div>
        )}
        {facts.map((f) => <p key={f}>{f}</p>)}
      </div>
    </li>
  )
}

const FEELINGS = [{ value: 1, label: 'Closer' }, { value: 0, label: 'The same' }, { value: -1, label: 'Further' }] as const

/** One number or one tap for each goal. */
function CheckInForm({ goals: all, onSaved }: { goals: Goal[]; onSaved: (day?: string) => Promise<void> }) {
  const sunday = lastSunday()
  const older = sunday ? all.filter((g) => g.started <= sunday) : []
  const [last, setLast] = useState(() => checkInDue(older)) // about last week, which is over
  const day = last ? sunday : undefined
  const goals = day ? older : all
  const [numbers, setNumbers] = useState<Record<string, string>>({})
  const [feelings, setFeelings] = useState<Record<string, -1 | 0 | 1>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const items: CheckIn[] = []
    for (const g of goals) {
      if (g.target === null) {
        const feeling = feelings[g.id]
        if (feeling !== undefined) items.push({ goalId: g.id, feeling })
        continue
      }
      const text = numbers[g.id] ?? ''
      if (text.trim() === '') continue // left out this time
      const value = readNumber(text)
      if (value === undefined) return setError(t('Fill in a number for {goal}.', { goal: g.title }))
      items.push({ goalId: g.id, value })
    }
    if (items.length === 0) return setError(t('Fill in at least one goal.'))
    setBusy(true)
    setError('')
    try {
      await api.checkIn(items, day)
      await onSaved(day)
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="notice stack" aria-label={t('Check in')} onSubmit={submit} noValidate>
      <h2>{day ? t('How did last week end?') : t('Where are you now?')}</h2>
      {older.length > 0 && (
        <div className="row" role="group" aria-label={t('Which week is this about?')}>
          <button type="button" className="word" aria-pressed={last} onClick={() => setLast(true)}>{t('Last week')}</button>
          <button type="button" className="word" aria-pressed={!last} onClick={() => setLast(false)}>{t('This week')}</button>
        </div>
      )}
      <p className="soft">{t("Leave out what you don't know.")}</p>
      {goals.map((g) => (g.target !== null
        ? <label key={g.id} className="field">{g.title}{g.unit && t(', in {unit}', { unit: g.unit })}<span className="soft">{t('Last time {amount}', { amount: amount(g.value ?? g.start ?? 0, g.unit) })}</span><input inputMode="decimal" value={numbers[g.id] ?? ''} onChange={(e) => setNumbers({ ...numbers, [g.id]: e.target.value })} /></label>
        : (
          <fieldset key={g.id}>
            <legend>{g.title}</legend>
            <div className="row">{FEELINGS.map((f) => <button key={f.value} type="button" className="word" aria-pressed={feelings[g.id] === f.value} onClick={() => setFeelings({ ...feelings, [g.id]: f.value })}>{t(f.label)}</button>)}</div>
          </fieldset>
        )))}
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{t('Save check-in')}</button>
    </form>
  )
}
