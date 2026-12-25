import { useState } from 'react'
import { ACTIVE, api, messageOf, stepCount, type Goal } from '../lib/api'
import { Calendar } from './Calendar'
import { GoalForm } from './GoalForm'
import { Thumb } from './Thumb'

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
      <div className="narrow stack">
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

  const rows = (list: Goal[], label: string) => (
    <ul className="rows" aria-label={label}>
      {list.map((g) => (
        <li key={g.id}>
          <Thumb goal={g} />
          <div>
            <h3>{g.title}</h3>
            <p>{g.why}</p>
            <p className="soft">{stepCount(g.steps)}</p>
          </div>
        </li>
      ))}
    </ul>
  )
  const quiet = goals.slice(ACTIVE)
  return (
    <div className="board">
      <Calendar goals={goals} />
      <section>
        <header>
          <h2>Goals</h2>
          <button className="secondary" onClick={() => setView({ name: 'edit' })}>Edit goals</button>
        </header>
        {rows(goals.slice(0, ACTIVE), 'With reminders')}
        {quiet.length > 0 && (
          <>
            <p className="soft">These send no reminders. Move one into your first three to change that.</p>
            {rows(quiet, 'Without reminders')}
          </>
        )}
      </section>
    </div>
  )
}
