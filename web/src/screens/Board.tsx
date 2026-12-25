import { useState } from 'react'
import { ACTIVE, api, messageOf, stepCount, type Goal } from '../lib/api'
import { GoalForm } from './GoalForm'
import { Print } from './Print'

type View = { name: 'board' | 'edit' | 'new' } | { name: 'goal'; goal: Goal }

export function Board({ goals, reload }: { goals: Goal[]; reload: () => Promise<void> }) {
  const [view, setView] = useState<View>({ name: 'board' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (view.name === 'new' || view.name === 'goal') {
    const back = () => setView({ name: 'edit' })
    return (
      <div className="narrow">
        <GoalForm
          heading={view.name === 'new' ? 'New goal' : 'Edit goal'}
          goal={view.name === 'goal' ? view.goal : undefined}
          onCancel={back}
          onSaved={async () => { await reload(); back() }}
        />
      </div>
    )
  }

  async function move(index: number, by: number) {
    const ids = goals.map((g) => g.id)
    ids.splice(index + by, 0, ...ids.splice(index, 1))
    setBusy(true)
    setError('')
    try {
      await api.reorder(ids)
      await reload()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  if (view.name === 'edit') {
    return (
      <div className="narrow stack sheet">
        <h1>Edit goals</h1>
        <p className="soft">The first three send reminders. The rest only show on Today, on their days.</p>
        {error && <p role="alert">{error}</p>}
        <ol className="order">
          {goals.map((g, i) => (
            <li key={g.id}>
              <span>{g.title}</span>
              <button aria-label={`Move ${g.title} up`} disabled={busy || i === 0} onClick={() => move(i, -1)}>Up</button>
              <button aria-label={`Move ${g.title} down`} disabled={busy || i === goals.length - 1} onClick={() => move(i, 1)}>Down</button>
              <button aria-label={`Edit ${g.title}`} onClick={() => setView({ name: 'goal', goal: g })}>Edit</button>
            </li>
          ))}
        </ol>
        <button className="secondary" onClick={() => setView({ name: 'new' })}>Add a goal</button>
        <button className="primary" onClick={() => setView({ name: 'board' })}>Back to the board</button>
      </div>
    )
  }

  const prints = (list: Goal[]) => list.map((g) => (
    <Print key={g.id} goal={g}>
      <div className="words">
        <h2>{g.title}</h2>
        {g.photoVersion > 0 && <p>{g.why}</p>}
        <p className="soft">{stepCount(g.steps)}</p>
      </div>
    </Print>
  ))
  const quiet = goals.slice(ACTIVE)
  return (
    <>
      <header className="board-top">
        <h1>My board</h1>
        <button className="secondary" onClick={() => setView({ name: 'edit' })}>Edit goals</button>
      </header>
      <ul className="wall" aria-label="With reminders">{prints(goals.slice(0, ACTIVE))}</ul>
      {quiet.length > 0 && (
        <>
          <p className="wall-note">These send no reminders. Move one into your first three to change that.</p>
          <ul className="wall small" aria-label="Without reminders">{prints(quiet)}</ul>
        </>
      )}
    </>
  )
}
