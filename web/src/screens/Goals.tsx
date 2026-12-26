import { useEffect, useState } from 'react'
import { ACTIVE, api, messageOf, stepCount, stepFor, type Goal, type Piece } from '../lib/api'
import { colorsOf } from '../lib/ideas'
import { picturesOf } from '../lib/photos'
import { amount, dueDates, longDate, progressOf, rungs, shortDate } from '../lib/progress'
import { tinted } from '../lib/tinted'
import { Check, Down } from './Icons'
import { Banner } from './Banner'
import { Switch } from './Switch'
import { GoalForm } from './GoalForm'

type View = { name: 'list' | 'new' } | { name: 'edit'; goal: Goal }

interface Props {
  goals: Goal[]
  ai: boolean
  openId?: string // a goal to show right away, tapped on the board
  editId?: string // a goal to change right away, from the review
  checking: boolean // the goals may have changed since they were saved here
  reload: () => Promise<void>
  onSwitch: (to: 'plan' | 'progress') => void
}

/** Every goal in order of priority, from the big aim down to today's step. */
export function Goals({ goals, ai, openId, editId, checking, reload, onSwitch }: Props) {
  const editing = goals.find((g) => g.id === editId)
  const [view, setView] = useState<View>(editing ? { name: 'edit', goal: editing } : { name: 'list' })
  const [open, setOpen] = useState(openId ?? goals[0]?.id)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { if (openId) document.getElementById(`goal-${openId}`)?.scrollIntoView() }, [openId])

  if (view.name !== 'list') {
    const back = () => setView({ name: 'list' })
    return (
        <GoalForm ai={ai} heading={view.name === 'new' ? 'New goal' : 'Edit goal'} goal={view.name === 'edit' ? view.goal : undefined}
          onCancel={back} onSaved={async () => { await reload(); back() }} />
    )
  }

  async function run(action: () => Promise<unknown>) {
    if (busy || checking) return
    setBusy(true)
    setError('')
    try {
      await action()
      await reload()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }
  function move(index: number, by: number) {
    const ids = goals.map((g) => g.id)
    ids.splice(index + by, 0, ...ids.splice(index, 1))
    return run(() => api.reorder(ids))
  }

  const pictures = picturesOf(goals)
  const colors = colorsOf(goals)
  return (
    <>
      <Banner of="goals"><h1>Goals</h1></Banner>
      <div className="goals">
      <Switch on="plan" onChange={onSwitch} />
      <p className="soft">In order of priority. The first three get days in your week; the rest wait their turn.</p>
      {error && <p role="alert">{error}</p>}
      <ol aria-label="Goals">
        {goals.map((g, i) => {
          const shown = open === g.id
          return (
            <li key={g.id} id={`goal-${g.id}`} className="goal" style={tinted(colors.get(g.id))}>
              <button className="strip" aria-expanded={shown} onClick={() => setOpen(shown ? undefined : g.id)}>
                {pictures.get(g.id)!.slice(0, 4).map((src, j) => <img key={j} src={src} alt="" />)}
                <span className="tint" />
                <span className="pool"><b>{g.title}</b><span>{i < ACTIVE ? `${g.perWeek} times a week` : 'waiting'}</span></span>
                <i className="open"><Down /></i>
              </button>
              {shown && (
                <div className="inside">
                  <img className="behind" src={pictures.get(g.id)![0]} alt="" />
                  {(g.why || progressOf(g) !== undefined) && <div>{g.why && <p className="why">{g.why}</p>}<Way goal={g} /></div>}
                  <Ladder goal={g} onTick={(piece) => run(() => api.tickPiece(piece.id, !piece.done))} />
                  <div className="row">
                    <button className="secondary" aria-label={`Edit ${g.title}`} disabled={checking} onClick={() => setView({ name: 'edit', goal: g })}>Edit</button>
                    <button className="secondary" aria-label={`Move ${g.title} up`} disabled={i === 0} onClick={() => move(i, -1)}>More important</button>
                    <button className="secondary" aria-label={`Move ${g.title} down`} disabled={i === goals.length - 1} onClick={() => move(i, 1)}>Less important</button>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ol>
      <button className="primary" onClick={() => setView({ name: 'new' })}>Add a goal</button>
      </div>
    </>
  )
}

/** How far along the goal is, as a line. */
function Way({ goal }: { goal: Goal }) {
  const way = progressOf(goal)
  if (way === undefined) return null
  const percent = Math.round(Math.min(1, Math.max(0, way)) * 100)
  return (
    <div className="way">
      <div className="line" role="img" aria-label={`${percent}% of the way`}><i className="walked" style={{ width: `${percent}%` }} /><i className="dot" style={{ left: `${percent}%` }} /></div>
      <p>{goal.target !== null ? `${amount(goal.value ?? goal.start ?? 0, goal.unit)} of ${amount(goal.target, goal.unit)}` : `${percent}% of the pieces done`}</p>
    </div>
  )
}

function Ladder({ goal, onTick }: { goal: Goal; onTick: (piece: Piece) => void }) {
  const steps = rungs(goal)
  const due = dueDates(goal)
  const tick = (p: Piece) => (
    <button className="tick" role="checkbox" aria-checked={p.done} onClick={() => onTick(p)}><i>{p.done && <Check />}</i>{p.title}</button>
  )
  return (
    <>
      {steps.length > 0 && (
        <dl className="rungs">
          {steps.map((s) => <div key={s.label}><dt>{s.label}</dt><dd>{amount(s.value, goal.unit)} <span className="soft">by {shortDate(s.date)}</span></dd></div>)}
        </dl>
      )}
      {steps.length === 0 && goal.deadline && <p className="soft">By {longDate(goal.deadline)}</p>}
      {goal.pieces.length > 0 && (
        <ol className="pieces" aria-label={`Pieces of ${goal.title}`}>
          {goal.pieces.map((p, i) => (
            <li key={p.id} data-done={p.done}>
              <div>{p.pieces.length ? <h3>{p.title}</h3> : tick(p)}{due[i] && !p.done && <span className="soft">by {shortDate(due[i])}</span>}</div>
              {p.pieces.length > 0 && <ul>{p.pieces.map((s) => <li key={s.id} data-done={s.done}>{tick(s)}</li>)}</ul>}
            </li>
          ))}
        </ol>
      )}
      <dl className="rungs">
        <div><dt>The next step</dt><dd>{stepFor(goal, 'medium')}</dd></div>
        <div><dt>On a low day</dt><dd>{goal.stepLow}</dd></div>
        <div><dt>So far</dt><dd>{stepCount(goal.steps)}</dd></div>
      </dl>
    </>
  )
}
