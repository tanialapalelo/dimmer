import { useState } from 'react'
import { ACTIVE, api, messageOf, stepCount, type Goal } from '../lib/api'
import { GoalForm } from './GoalForm'
import { Photo } from './Photo'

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
        <p className="soft">The first three are active and send reminders. The rest wait for later.</p>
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

  const later = goals.slice(ACTIVE)
  return (
    <>
      <header className="board-top">
        <h1>My board</h1>
        <button className="secondary" onClick={() => setView({ name: 'edit' })}>Edit goals</button>
      </header>
      <ul className="tiles">
        {goals.slice(0, ACTIVE).map((g) => (
          <li key={g.id}>
            <Photo goal={g} />
            <div><strong>{g.title}</strong><span>{stepCount(g.steps)}</span></div>
          </li>
        ))}
      </ul>
      {later.length > 0 && (
        <section className="later" aria-label="Later">
          <h2>Later</h2>
          {later.map((g) => <p key={g.id}>{g.title}</p>)}
        </section>
      )}
    </>
  )
}
