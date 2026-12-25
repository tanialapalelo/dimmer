import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { api, messageOf, photoUrl, stepCount, stepFor, type Goal, type Level } from '../lib/api'
import { goalColor } from '../lib/color'
import { Battery, Check } from './Icons'
import { InstallNotice } from './InstallApp'
import { Reminders } from './Reminders'

const LEVELS: { value: Level; label: string }[] = [
  { value: 'low', label: 'Low energy' },
  { value: 'medium', label: 'Medium energy' },
  { value: 'full', label: 'Full energy' },
]

interface Props {
  goals: Goal[]
  checking: boolean // the goals may have changed since they were saved here
  pushKey: string
  onSaved: (id: string, done: boolean) => void
}

export function Today({ goals, checking, pushKey, onSaved }: Props) {
  const [level, setLevel] = useState<Level>('medium')
  const [more, setMore] = useState(false)
  const moreTiles = useRef<HTMLDivElement>(null)

  // They open below the screen, where nobody would see them.
  useEffect(() => { if (more) moreTiles.current?.querySelector('ul')?.scrollIntoView() }, [more])

  const now = new Date()
  const weekday = now.getDay() || 7
  const planned = goals.filter((g) => g.days.includes(weekday))
  const others = goals.filter((g) => !g.days.includes(weekday))
  const free = planned.length === 0
  const tiles = (list: Goal[], label: string) => (
    <ul className="tiles" aria-label={label} data-count={list.length}>
      {list.map((g) => <Tile key={g.id} goal={g} level={level} checking={checking} onSaved={onSaved} />)}
    </ul>
  )

  return (
    <>
      <div className="today">
        <header>
          <div>
            <h1>{now.toLocaleDateString('en-GB', { weekday: 'long' })}</h1>
            <p className="soft">{now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, {LEVELS.find((l) => l.value === level)!.label.toLowerCase()}</p>
          </div>
          <div className="energy" role="group" aria-label="How much energy today?">
            {LEVELS.map((l) => (
              <button key={l.value} aria-label={l.label} aria-pressed={l.value === level} onClick={() => setLevel(l.value)}><Battery level={l.value} /></button>
            ))}
          </div>
        </header>
        <Reminders pushKey={pushKey}><InstallNotice /></Reminders>
        {free && <p className="tiles-note">Nothing planned today. If you feel like it:</p>}
        {free ? tiles(others, 'Goals') : tiles(planned, 'Planned today')}
        {!free && others.length > 0 && (
          <button className="more" aria-expanded={more} onClick={() => setMore(!more)}>
            {others.length} more {others.length === 1 ? 'goal' : 'goals'}, not planned today
          </button>
        )}
      </div>
      {!free && more && <div className="more-tiles" ref={moreTiles}>{tiles(others, 'Not planned today')}</div>}
    </>
  )
}

/** A goal's photo, grey until today's step is done; tapping it spreads the color from the finger. */
function Tile({ goal, level, checking, onSaved }: { goal: Goal; level: Level; checking: boolean; onSaved: (id: string, done: boolean) => void }) {
  const [wanted, setWanted] = useState<boolean>() // while it is being saved
  const busy = wanted !== undefined
  const [error, setError] = useState('')
  const [from, setFrom] = useState<CSSProperties>({})

  async function toggle(event: MouseEvent) {
    if (busy) return
    const box = event.currentTarget.getBoundingClientRect()
    // A key press has no place on the photo, so it starts from the middle.
    setFrom(event.detail === 0 ? {} : { '--x': `${event.clientX - box.x}px`, '--y': `${event.clientY - box.y}px` } as CSSProperties)
    setWanted(!goal.doneToday)
    setError('')
    try {
      await (goal.doneToday ? api.undoDone(goal.id) : api.markDone(goal.id, level))
      onSaved(goal.id, !goal.doneToday)
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setWanted(undefined)
    }
  }

  // The color answers the finger at once, and goes back if saving fails.
  const on = wanted ?? goal.doneToday
  return (
    <li className="tile" data-on={on} style={from}>
      {goal.photoVersion > 0
        ? <><img className="grey" src={photoUrl(goal)} alt="" /><img className="color" src={photoUrl(goal)} alt="" /></>
        : <><div className="grey" /><div className="color" style={{ background: goalColor(goal.id) }} /></>}
      <button aria-label={`Done: ${goal.title}`} aria-pressed={on} aria-disabled={busy} disabled={checking} onClick={toggle}><Check /></button>
      <div className="words">
        <h2>{goal.doneToday ? goal.title : stepFor(goal, level)}</h2>
        <p>{goal.doneToday ? `Done, ${stepCount(goal.steps)} so far` : goal.title}</p>
        {error && <p role="alert">{error}</p>}
      </div>
    </li>
  )
}
