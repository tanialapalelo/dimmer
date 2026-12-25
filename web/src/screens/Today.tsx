import { useEffect, useState } from 'react'
import { ACTIVE, api, messageOf, stepCount, stepFor, type Goal, type Level } from '../lib/api'
import { InstallNotice } from './InstallApp'
import { Photo } from './Photo'
import { Reminders } from './Reminders'

const LEVELS: { value: Level; label: string; color: string }[] = [
  { value: 'low', label: 'Low', color: '#c5d6fa' },
  { value: 'medium', label: 'Medium', color: '#ffd3c4' },
  { value: 'full', label: 'Full', color: '#ffc24a' },
]

interface Props {
  goals: Goal[]
  checking: boolean // the goals may have changed since they were saved here
  pushKey: string
  reload: () => Promise<void>
}

export function Today({ goals, checking, pushKey, reload }: Props) {
  const [level, setLevel] = useState<Level>('medium')
  const [picked, setPicked] = useState<string>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const active = goals.slice(0, ACTIVE)
  const weekday = new Date().getDay() || 7
  const planned = active.find((g) => g.days.includes(weekday))
  const goal = active.find((g) => g.id === picked) ?? planned ?? active[0]!

  // The phone's status bar takes the color of the page below it.
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (!meta) return
    meta.content = LEVELS.find((l) => l.value === level)!.color
    return () => { meta.content = '#ffffff' }
  }, [level])

  async function toggleDone() {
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

  function pickNext() {
    setError('')
    setPicked(active[(active.indexOf(goal) + 1) % active.length]!.id)
  }

  return (
    <div className="today" data-level={level}>
      <fieldset className="energy">
        <legend>How much energy today?</legend>
        <div className="segments">
          {LEVELS.map(({ value, label }) => (
            <label key={value}>
              <input type="radio" name="energy" checked={level === value} onChange={() => setLevel(value)} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="today-photo"><Photo goal={goal} /></div>
      <section className="step stack" aria-label="Today's step">
        {!planned && !picked && <p className="soft">Nothing planned today. If you feel like it:</p>}
        <div>
          <p className="soft">{goal.title}</p>
          <h1>{goal.doneToday ? 'Done for today' : stepFor(goal, level)}</h1>
          {goal.doneToday && <p className="soft">{stepCount(goal.steps)} so far</p>}
        </div>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy || checking} onClick={toggleDone}>
          {checking ? 'Updating…' : goal.doneToday ? 'Undo' : 'Done'}
        </button>
        {active.length > 1 && <button className="secondary" onClick={pickNext}>Pick another goal</button>}
        <Reminders pushKey={pushKey}><InstallNotice /></Reminders>
      </section>
    </div>
  )
}
