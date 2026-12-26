import { useEffect, useRef, useState } from 'react'
import { ACTIVE, api, messageOf, stepCount, stepFor, type Goal, type Level } from '../lib/api'
import { dateOf } from '../lib/month'
import { pictureOf, picturesOf, ready } from '../lib/photos'
import { checkInDue } from '../lib/progress'
import { Ring } from './Icons'
import { InstallNotice } from './InstallApp'
import { Reminders } from './Reminders'

const LEVELS: { value: Level; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'full', label: 'Full' },
]

interface Props {
  goals: Goal[]
  link?: 'checking' | 'offline' // the goals may have changed since they were saved here
  pushKey: string
  onSaved: (id: string, done: boolean) => void
  reload: () => Promise<void>
  onReview: () => void
}

export function Today({ goals, link, pushKey, onSaved, reload, onReview }: Props) {
  const [level, setLevel] = useState<Level>('medium')
  const checking = link === 'checking'
  const [more, setMore] = useState(false)
  const moreBands = useRef<HTMLDivElement>(null)

  // They open below the screen, where nobody would see them.
  useEffect(() => { if (more) moreBands.current?.scrollIntoView() }, [more])

  const now = new Date()
  const today = dateOf(now)
  const pictures = picturesOf(goals)
  const isPlanned = (g: Goal) => g.doneToday || g.week.some((d) => d.date === today)
  const planned = goals.filter(isPlanned)
  const others = goals.filter((g) => !isPlanned(g))
  // A board saved last week doesn't know this week's days.
  const monday = dateOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)))
  const noPlan = link !== undefined && !goals.some((g) => g.doneToday || g.week.some((d) => d.date >= monday))
  const bands = (list: Goal[], label: string) => (
    <ul className="bands" aria-label={label} data-count={Math.min(list.length, 4)}>
      {list.map((g, i) => (
        <Band key={g.id} goal={g} level={level} side={i % 2} pictures={pictures.get(g.id)!} checking={checking} onSaved={onSaved}
          onLater={label === 'Planned today' ? reload : undefined} />
      ))}
    </ul>
  )

  return (
    <>
      <div className="today">
        <h1 className="pool">{now.toLocaleDateString('en-GB', { weekday: 'long' })}</h1>
        {planned.length > 0
          ? bands(planned, 'Planned today')
          : <div className="rest"><img src={ready('dusk')} alt="" /><div className="tint" /><p className="pool">{noPlan ? <>Your plan for this week<br />{checking ? 'is on its way.' : 'comes when you are online.'}</> : <>Nothing planned today.<br />Rest, or pick something below.</>}</p></div>}
        <div className="energy" role="group" aria-label="How much energy today?">
          <span>Energy today</span>
          {LEVELS.map((l) => <button key={l.value} aria-label={`${l.label} energy`} aria-pressed={l.value === level} onClick={() => setLevel(l.value)}>{l.label}</button>)}
        </div>
      </div>
      <div className="notices">
        <Reminders pushKey={pushKey}><InstallNotice /></Reminders>
        {checkInDue(goals) && (
          <section className="notice stack" aria-label="Check-in">
            <p>It has been a week. Are you closer?</p>
            <button className="secondary" onClick={onReview}>Look back, one minute</button>
          </section>
        )}
      </div>
      {others.length > 0 && (
        <button className="more" aria-expanded={more} onClick={() => setMore(!more)}>
          {others.length} more {others.length === 1 ? 'goal' : 'goals'}, not planned today
        </button>
      )}
      {more && others.length > 0 && <div ref={moreBands}>{bands(others, 'Not planned today')}</div>}
      <Week goals={goals.slice(0, ACTIVE)} today={now} pictures={pictures} />
    </>
  )
}

interface BandProps {
  goal: Goal
  level: Level
  side: number
  pictures: string[]
  checking: boolean
  onSaved: (id: string, done: boolean) => void
  onLater?: () => Promise<void> // missing when there is nothing to put off
}

/** A goal's pictures with today's step on them; tapping draws a circle around it. */
function Band({ goal, level, side, pictures, checking, onSaved, onLater }: BandProps) {
  const [wanted, setWanted] = useState<boolean>() // while it is being saved
  const [moving, setMoving] = useState(false)
  const busy = wanted !== undefined || moving
  const [error, setError] = useState('')

  async function toggle() {
    if (busy) return
    setWanted(!goal.doneToday)
    setError('')
    try {
      await (goal.doneToday ? api.undoDone(goal.id) : api.markDone(goal.id, level, level === 'low' ? undefined : goal.next?.id))
      onSaved(goal.id, !goal.doneToday)
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setWanted(undefined)
    }
  }

  async function later() {
    if (busy || !onLater) return
    setMoving(true)
    setError('')
    try {
      await api.notToday(goal.id)
      await onLater()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setMoving(false)
    }
  }

  // The circle answers the finger at once, and goes away if saving fails.
  const on = wanted ?? goal.doneToday
  return (
    <li className="band" data-on={on} data-side={side}>
      {pictures.map((src, i) => <img key={i} src={src} alt="" />)}
      <div className="tint" />
      <button className="tap" aria-label={`Done: ${goal.title}`} aria-pressed={on} aria-disabled={busy} disabled={checking} onClick={toggle} />
      <div className="words pool">
        <h2>{goal.doneToday ? goal.title : stepFor(goal, level)}</h2>
        <p>{goal.doneToday ? `Done, ${stepCount(goal.steps)} so far` : goal.title}</p>
        <Ring />
      </div>
      {onLater && !on && <button className="later" aria-label={`Not today: ${goal.title}`} aria-disabled={busy} disabled={checking} onClick={later}>Not today</button>}
      {error && <p role="alert">{error}</p>}
    </li>
  )
}

/** The seven days, as Dimmer planned them. */
function Week({ goals, today, pictures }: { goals: Goal[]; today: Date; pictures: Map<string, string[]> }) {
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7))
  const days = Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i))
    // Days that passed without a step need no room.
    .filter((day) => dateOf(day) >= dateOf(today) || goals.some((g) => g.week.some((d) => d.date === dateOf(day))))
  return (
    <section className="week" aria-label="This week">
      <h2>This week</h2>
      <ol>
        {days.map((day) => {
          const date = dateOf(day)
          const steps = goals.flatMap((goal) => goal.week.filter((d) => d.date === date).map((d) => ({ goal, done: d.done || (goal.doneToday && date === dateOf(today)) })))
          return (
            <li key={date} aria-current={date === dateOf(today) ? 'date' : undefined}>
              <h3>{day.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })}</h3>
              {steps.length === 0 && <p className="soft">free</p>}
              {steps.map(({ goal, done }) => (
                <div key={goal.id} data-done={done}>
                  <img src={pictureOf(goal, pictures)} alt="" />
                  <p>{goal.title}{done && <span className="sr-only">, done</span>}</p>
                  {done && <Ring />}
                </div>
              ))}
            </li>
          )
        })}
      </ol>
      <p className="soft">Dimmer picks the days. A step you skip moves to a freer day, and a full week is never carried over.</p>
    </section>
  )
}
