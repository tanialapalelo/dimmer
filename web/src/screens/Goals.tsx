import { useEffect, useState } from 'react'
import { api, dayCount, messageOf, stepCount, timesAWeek, type Goal, type Piece } from '../lib/api'
import { colorsOf } from '../lib/ideas'
import { dateOf, weekday } from '../lib/month'
import { pictureOf, picturesOf } from '../lib/photos'
import { amount, longDate, progressOf, rungs, shortDate, wayOf } from '../lib/progress'
import { tinted } from '../lib/tinted'
import { nextLine } from '../lib/week'
import { Check, Down } from './Icons'
import { Banner } from './Banner'
import { DatePick } from './DatePick'
import { Hint } from './Hint'
import { Switch } from './Switch'
import { GoalForm } from './GoalForm'
import { Photo } from './Photo'
import { Streak } from './Streak'
import { Way } from './Way'
import { t } from '../lib/words'

interface Props {
  goals: Goal[]
  ai: boolean
  openId?: string // a goal to show right away, tapped on the board
  form?: string // the goal to change, or "new"
  title: string // what someone searched for, to start a new goal with
  checking: boolean // the goals may have changed since they were saved here
  reload: () => Promise<void>
  onSwitch: (to: 'plan' | 'progress') => void
  onForm: (form: string) => void
  onBack: () => void
  breakUntil: string // the last day of a break, empty without one
  onBreak: () => Promise<void> // after a break started or ended
}

/** Every goal in order of priority, from the big aim down to today's step. */
export function Goals({ goals, ai, openId, form, title, checking, reload, onSwitch, onForm, onBack, breakUntil, onBreak }: Props) {
  const [open, setOpen] = useState(openId ?? (goals.length === 1 ? goals[0]!.id : undefined))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { if (openId) document.getElementById(`goal-${openId}`)?.scrollIntoView() }, [openId])

  const editing = goals.find((g) => g.id === form)
  if (form === 'new' || editing) {
    return <GoalForm key={form} ai={ai} heading={editing ? t('Edit goal') : t('New goal')} title={title} goal={editing} goals={goals} breakUntil={breakUntil} onCancel={onBack} onSaved={async () => { await reload(); onBack() }} />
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
  const today = new Date()
  const week = goals.reduce((sum, g) => sum + (g.reached || g.kind === 'project' ? 0 : g.perWeek), 0)
  return (
    <>
      <Banner of="goals"><h1>{t('Goals')}</h1></Banner>
      <div className="goals">
      <Switch on="plan" onChange={onSwitch} />
      <Hint of="goals" />
      <p className="soft">{t('In order of priority: when goals share a day, the higher one comes first in your reminder. Together they ask for {steps} a week.', { steps: stepCount(week) })}{week > 21 && ` ${t('A day gets 3 steps at most, so goals further down get fewer days. Let one rest, or give it fewer days.')}`}</p>
      {error && <p role="alert">{error}</p>}
      <ol aria-label={t('Goals')}>
        {goals.map((g, i) => {
          const shown = open === g.id
          const next = nextLine(g, today, 'medium')
          return (
            <li key={g.id} id={`goal-${g.id}`} className="goal" style={tinted(colors.get(g.id))}>
              <button className="strip" aria-expanded={shown} onClick={() => setOpen(shown ? undefined : g.id)}>
                <Photo src={pictureOf(g, pictures)} width="(min-width: 800px) 620px, 60vw" loading="lazy" />
                <span className="about"><b>{g.title}</b><span>{g.reached ? t('reached') : g.perWeek === 0 ? t('resting') : g.kind === 'habit' ? daysOf(g) : wayOf(g)}</span>{next && <span className="soft">{next}</span>}</span>
                <i className="open"><Down /></i>
              </button>
              {shown && (
                <div className="inside">
                  <Photo className="behind" src={pictures.get(g.id)![0]!} width="600px" loading="lazy" />
                  {(g.why || g.reached || progressOf(g) !== undefined) && <div>{g.why && <p className="why">{g.why}</p>}<Way goal={g} /></div>}
                  {!g.reached && <Ladder goal={g} disabled={checking} onTick={(piece) => run(() => api.tickPiece(piece.id, !piece.done))} onDate={(piece, date, own) => run(() => api.dateStep(piece.id, date, own))} />}
                  <div className="row">
                    <button className="secondary" aria-label={t('Edit {goal}', { goal: g.title })} disabled={checking} onClick={() => onForm(g.id)}>{t('Edit')}</button>
                    <button className="secondary" aria-label={t('More important: {goal}', { goal: g.title })} disabled={checking || i === 0} onClick={() => move(i, -1)}>{t('More important')}</button>
                    <button className="secondary" aria-label={t('Less important: {goal}', { goal: g.title })} disabled={checking || i === goals.length - 1} onClick={() => move(i, 1)}>{t('Less important')}</button>
                    <button className="secondary" aria-label={g.reached ? t('Put {goal} back in my plan', { goal: g.title }) : t('I reached {goal}', { goal: g.title })} disabled={checking} onClick={() => run(() => api.setReached(g.id, !g.reached))}>{g.reached ? t('Back in my plan') : t('I reached this goal')}</button>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ol>
      <button className="primary" onClick={() => onForm('choose')}>{t('Add a goal')}</button>
      <div className="rhythm">
        <Streak goals={goals} today={today} breakUntil={breakUntil} disabled={checking} onChange={onBreak} />
      </div>
      </div>
    </>
  )
}

/** The days of a habit. How often it comes is mostly in its name already. */
const daysOf = (g: Goal) => (g.usual.length === 7 ? t('Every day') : g.usual.length === 0 ? timesAWeek(g.perWeek) : g.usual.map((d) => weekday(d)).join(', '))

interface LadderProps {
  goal: Goal
  disabled: boolean
  onTick: (piece: Piece) => void
  onDate: (piece: Piece, date: string | null, own: boolean) => void
}

/** What a goal comes down to: days for a habit, steps with dates, or a number for each week. */
function Ladder({ goal, disabled, onTick, onDate }: LadderProps) {
  const steps = rungs(goal)
  const late = goal.deadline !== null && goal.deadline < dateOf(new Date())
  return (
    <>
      {steps.length > 0 && (
        <dl className="rungs">
          {steps.map((s) => <div key={s.label}><dt>{t(s.label)}</dt><dd>{amount(s.value, goal.unit)} <span className="soft">{t('by {date}', { date: shortDate(s.date) })}</span></dd></div>)}
        </dl>
      )}
      {steps.length === 0 && goal.deadline && <p className="soft">{t(late ? 'The date you picked, {date}, has passed. Pick a new one under Edit, or say that you reached this goal.' : 'By {date}', { date: longDate(goal.deadline) })}</p>}
      {goal.kind === 'project' && goal.pieces.length > 0 && (
        <ol className="pieces" aria-label={t('Steps of {goal}', { goal: goal.title })}>
          {goal.pieces.map((p) => (
            <li key={p.id} data-done={p.done}>
              {p.heading ? <h3>{p.title}</h3> : <button className="tick" role="checkbox" aria-checked={p.done} disabled={disabled} onClick={() => onTick(p)}><i>{p.done && <Check />}</i>{p.title}</button>}
              {!p.heading && !p.done && <DatePick name={p.title} date={p.due} own={p.own} disabled={disabled} onPick={(date, own) => onDate(p, date, own)} />}
            </li>
          ))}
        </ol>
      )}
      <dl className="rungs">
        {goal.kind === 'habit' && (
          <>
            <div><dt>{t('What I do')}</dt><dd>{goal.stepMedium}</dd></div>
            <div><dt>{t('On a low day')}</dt><dd>{goal.stepLow}</dd></div>
            {goal.stepFull !== goal.stepMedium && <div><dt>{t('On a high day')}</dt><dd>{goal.stepFull}</dd></div>}
          </>
        )}
        {goal.kind !== 'project' && goal.usual.length > 0 && <div><dt>{t('Days')}</dt><dd>{goal.usual.map((d) => weekday(d)).join(', ')} <span className="soft">{goal.days.length ? t('you chose') : t('by Dimmer')}</span></dd></div>}
        {goal.steps > 0 && <div><dt>{t(goal.kind === 'habit' ? 'Done on' : 'Worked on it on')}</dt><dd>{dayCount(goal.steps)}</dd></div>}
      </dl>
    </>
  )
}
