import { useEffect, useState } from 'react'
import { api, messageOf, stepCount, stepFor, type Goal, type Level } from '../lib/api'
import { InstallNotice } from './InstallApp'
import { Print } from './Print'
import { Reminders } from './Reminders'

const LEVELS: { value: Level; label: string; wall: string }[] = [
  { value: 'low', label: 'Low', wall: '#dcb9c2' },
  { value: 'medium', label: 'Medium', wall: '#f3d9dd' },
  { value: 'full', label: 'Full', wall: '#fbe7e6' },
]

interface Props {
  goals: Goal[]
  checking: boolean // the goals may have changed since they were saved here
  pushKey: string
  reload: () => Promise<void>
}

export function Today({ goals, checking, pushKey, reload }: Props) {
  const [energy, setEnergy] = useState(1)
  const level = LEVELS[energy]!

  // The phone's status bar takes the color of the wall below it.
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (!meta) return
    meta.content = level.wall
    return () => { meta.content = LEVELS[1]!.wall }
  }, [level])

  const weekday = new Date().getDay() || 7
  const planned = goals.filter((g) => g.days.includes(weekday))
  const others = goals.filter((g) => !g.days.includes(weekday))
  const steps = (list: Goal[]) => list.map((g) => <Step key={g.id} goal={g} level={level.value} checking={checking} reload={reload} />)

  return (
    <div className="today" data-level={level.value}>
      <header className="energy">
        <h1>How much energy today?</h1>
        <div className="dimmer">
          <input type="range" min={0} max={2} aria-label="Energy" aria-valuetext={level.label} value={energy} onChange={(e) => setEnergy(Number(e.target.value))} />
          <div aria-hidden="true">{LEVELS.map((l) => <span key={l.value} data-on={l === level} onClick={() => setEnergy(LEVELS.indexOf(l))}>{l.label}</span>)}</div>
        </div>
        <Reminders pushKey={pushKey}><InstallNotice /></Reminders>
      </header>
      {planned.length > 0 ? (
        <>
          <ul className="wall" aria-label="Planned today">{steps(planned)}</ul>
          {others.length > 0 && (
            <details>
              <summary>{others.length} more {others.length === 1 ? 'goal' : 'goals'}, not planned today</summary>
              <ul className="wall small" aria-label="Not planned today">{steps(others)}</ul>
            </details>
          )}
        </>
      ) : (
        <>
          <p className="wall-note">Nothing planned today. If you feel like it:</p>
          <ul className="wall" aria-label="Goals">{steps(others)}</ul>
        </>
      )}
    </div>
  )
}

function Step({ goal, level, checking, reload }: { goal: Goal; level: Level; checking: boolean; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function toggle() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await (goal.doneToday ? api.undoDone(goal.id) : api.markDone(goal.id, level))
      await reload()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Print goal={goal}>
      <div className="words">
        <h2>{goal.doneToday ? goal.title : stepFor(goal, level)}</h2>
        <p className="soft">{goal.doneToday ? `Done today, ${stepCount(goal.steps)} so far` : goal.title}</p>
      </div>
      <button className="tick" aria-label={`Done: ${goal.title}`} aria-pressed={goal.doneToday} aria-disabled={busy} disabled={checking} onClick={toggle}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
      </button>
      {error && <p role="alert">{error}</p>}
    </Print>
  )
}
