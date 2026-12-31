import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { api, doneStepOf, extraFor, messageOf, stepCount, stepFor, type Goal, type Level, type Todo } from '../lib/api'
import { LEVELS, energyToday, setEnergy } from '../lib/energy'
import { dateOf } from '../lib/month'
import { colorsOf, ideaFor } from '../lib/ideas'
import { tinted } from '../lib/tinted'
import { pictureOf, picturesOf } from '../lib/photos'
import { amount, checkInDue, looksReached, shortDate, wayOf } from '../lib/progress'
import { finishOf, keepNotYet, notYetGoals } from '../lib/saved'
import { clock, useSecondsLeft, useTimer } from '../lib/timer'
import { Banner } from './Banner'
import { OnBreak } from './Break'
import { AddAmount } from './AddAmount'
import { Check } from './Icons'
import { InstallNotice } from './InstallApp'
import { Move } from './Move'
import { Note } from './Note'
import { Photo } from './Photo'
import { Reminders } from './Reminders'
import { locale, t } from '../lib/words'

interface Props {
  goals: Goal[]
  todos: Todo[]
  link?: 'checking' | 'offline' // the goals may have changed since they were saved here
  pushKey: string
  onStep: (id: string, done: boolean, step: string, level: Level) => void // after a goal's step was saved
  onNote: (id: string, note: string, day: string) => void // after a note was saved
  onFocus: (id: string) => void
  onTodos: (change: (old: Todo[]) => Todo[]) => void // after a to-do was saved
  reload: () => Promise<void>
  onReview: () => void
  breakUntil: string // the last day of a break, empty without one
  onBreak: () => Promise<void> // after a break started or ended
}

/** Today's list: one step for each goal that Dimmer planned, and what you added yourself. */
export function Today({ goals, todos, link, pushKey, onStep, onNote, onFocus, onTodos, reload, onReview, breakUntil, onBreak }: Props) {
  const checking = link === 'checking'
  const [level, setLevel] = useState<Level>(energyToday)
  const [more, setMore] = useState(false)
  const [late, setLate] = useState(false) // ticked something for yesterday, so it stays in sight to take back
  const [again, setAgain] = useState<string>() // a goal to add another amount to
  const [moved, setMoved] = useState('') // where a step just went
  const [notYet, setNotYet] = useState(notYetGoals)

  const now = new Date()
  const today = dateOf(now)
  const pictures = picturesOf(goals)
  const colors = colorsOf(goals)
  const isPlanned = (g: Goal) => g.doneToday || g.week.some((d) => d.date === today)
  const planned = goals.filter(isPlanned)
  // A step whose day has passed waits here, without blame, until it gets another day.
  const isLate = (g: Goal) => !g.reached && !isPlanned(g) && !!g.next?.due && g.next.due < today
  const passed = goals.filter(isLate)
  const others = goals.filter((g) => !isPlanned(g) && !g.reached && !isLate(g))
  const resting = breakUntil >= today // both like "2027-01-05"
  const yesterday = dateOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))
  const before = goals.filter((g) => g.yesterday)
  const missed = before.some((g) => !g.yesterday!.done)
  // A board saved last week doesn't know this week's days.
  const monday = dateOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)))
  const noPlan = link !== undefined && !goals.some((g) => g.doneToday || g.week.some((d) => d.date >= monday))
  const why = planned.find((g) => !g.doneToday) ?? planned[0] ?? goals[0]
  const all = planned.length + todos.length
  const done = planned.filter((g) => g.doneToday).length + todos.filter((item) => item.done).length

  const step = (g: Goal) => {
    const looks = { disabled: checking, picture: pictureOf(g, pictures), color: colors.get(g.id) }
    const move = !g.doneToday && (isPlanned(g) || isLate(g)) && <Move goal={g} now={now} late={isLate(g)} disabled={checking} onMoved={async (to) => { setMoved(`${g.title}: ${to}`); await reload() }} />
    const undo = async () => { await api.undoDone(g.id); await reload() }
    if (g.kind === 'number' && (!g.doneToday || again === g.id)) {
      return <AddAmount key={g.id} goal={g} level={level} {...looks} onAdded={async () => { await reload(); setAgain(undefined) }}>{g.doneToday ? <button className="act" onClick={() => setAgain(undefined)}>{t('Cancel')}</button> : move}</AddAmount>
    }
    const title = !g.doneToday ? stepFor(g, level) : g.kind === 'number' && g.added > 0 ? t('Added {amount}', { amount: amount(g.added, g.unit) }) : doneStepOf(g) || stepFor(g, level)
    const about = g.kind !== 'habit' ? `${g.title}, ${wayOf(g)}` : g.doneToday ? t('{goal}, {steps} so far', { goal: g.title, steps: stepCount(g.steps) }) : g.title
    return (
      <Row key={g.id} title={title} extra={g.doneToday ? undefined : extraFor(g, level)} name={`${title}, ${g.title}`} done={g.doneToday} {...looks}
        about={isLate(g) ? t('{goal}. {date} has passed.', { goal: g.title, date: shortDate(g.next!.due!) }) : about}
        save={async (on) => {
          if (!on && g.kind === 'number') return undo()
          await (on ? api.markDone(g.id, level, g.next?.id) : api.undoDone(g.id))
          onStep(g.id, on, g.kind === 'project' && g.next ? g.next.title : title, level)
          if (g.kind === 'project') await reload() // the next step takes its place, and dates move along
        }}>
        {g.doneToday ? <Note goal={g} day={today} disabled={checking} onSaved={(note) => onNote(g.id, note, today)} /> : <TimerButton goal={g} onClick={() => onFocus(g.id)} />}
        {g.doneToday && g.kind === 'number' && <button className="act" aria-label={`${t('Add more')}: ${g.title}`} disabled={checking} onClick={() => setAgain(g.id)}>{t('Add more')}</button>}
        {move}
      </Row>
    )
  }
  const lateStep = (g: Goal) => {
    const { done, step } = g.yesterday!
    const title = done && step ? step : stepFor(g, 'medium')
    if (g.kind === 'number' && !done) return <AddAmount key={g.id} goal={g} level="medium" day={yesterday} disabled={checking} picture={pictureOf(g, pictures)} color={colors.get(g.id)} onAdded={async () => { setLate(true); await reload() }} />
    return (
      <Row key={g.id} title={title} about={g.title} name={`${t('Yesterday')}: ${title}, ${g.title}`} done={done} disabled={checking} picture={pictureOf(g, pictures)} color={colors.get(g.id)}
        save={async (on) => {
          await (on ? api.markDone(g.id, 'medium', g.next?.id, yesterday) : api.undoDone(g.id, yesterday))
          setLate(true)
          await reload()
        }} />
    )
  }
  const todo = (item: Todo) => {
    const goal = goals.find((g) => g.id === item.goalId)
    return (
      <Row key={item.id} title={item.title} about={goal?.title} name={goal ? `${item.title}, ${goal.title}` : item.title} done={item.done} disabled={checking}
        picture={goal && pictureOf(goal, pictures)} color={goal && colors.get(goal.id)}
        save={async (on) => { await api.tickTodo(item.id, on); onTodos((old) => old.map((o) => (o.id === item.id ? { ...o, done: on } : o))) }}
        action={{ label: t('Remove'), danger: true, name: `${t('Remove')}: ${item.title}`, run: async () => { await api.deleteTodo(item.id); onTodos((old) => old.filter((o) => o.id !== item.id)) } }} />
    )
  }

  return (
    <>
      <Banner of="today" names={bannerOf(goals, now)}>
        <h1>{now.toLocaleDateString(locale(), { weekday: 'long' })}</h1>
        <p>{all === 0 ? now.toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) : done === all ? t('Everything is done') : t('{done} of {all} done', { done, all })}</p>
      </Banner>
      <div className="day">
      <Energy level={level} onPick={(l) => { setLevel(l); setEnergy(l) }} />
      <div className="today">
        {resting && <OnBreak until={breakUntil} disabled={checking} onChange={onBreak} />}
        {goals.filter((g) => looksReached(g) && !notYet.includes(finishOf(g))).map((g) => <Reached key={g.id} goal={g} disabled={checking} reload={reload} onNotYet={() => setNotYet(keepNotYet(finishOf(g)))} />)}
        {planned.length === 0 && !resting && (
          <p className="soft">{noPlan ? checking ? t('Your plan for this week is on its way.') : t('Your plan for this week comes when you are online.') : t('No goal is planned today. Rest, or add something small.')}</p>
        )}
        {all > 0 && <ul className="todos" aria-label={t('To do today')}>{planned.map(step)}{todos.map(todo)}</ul>}
        <p role="status" className="moved">{moved}</p>
        {passed.length > 0 && !resting && (
          <section className="late" aria-label={t('Waiting for a new day')}>
            <h2>{t('Waiting for a new day')}</h2>
            <ul className="todos">{passed.map(step)}</ul>
          </section>
        )}
        <AddTodo goals={goals} disabled={checking} onAdded={(added) => onTodos((old) => [...old.filter((o) => o.id !== added.id), added])} />
        {(missed || late) && (
          <section className="late" aria-label={t('Yesterday')}>
            <h2>{t('Did it yesterday, but forgot to tick?')}</h2>
            <ul className="todos">{before.map(lateStep)}</ul>
          </section>
        )}
        {others.length > 0 && (
          <section>
            <button className="more" aria-expanded={more} onClick={() => setMore(!more)}>{t('Do something extra')}</button>
            {more && <ul className="todos" aria-label={t('Not planned today')}>{others.map(step)}</ul>}
          </section>
        )}
      </div>
      {/* Room for it only where the list stands beside it */}
      {why && <figure className="reason" style={tinted(colors.get(why.id))}><Photo src={pictures.get(why.id)!.at(1) ?? pictureOf(why, pictures)} width="(min-width: 1000px) 400px, 1px" loading="lazy" /><figcaption>{why.line || why.title}</figcaption></figure>}
      <div className="notices">
        <Reminders pushKey={pushKey}><InstallNotice /></Reminders>
        {!resting && checkInDue(goals) && (
          <section className="notice stack" aria-label={t('Check-in')}>
            <p>{t('It has been a week. Are you closer?')}</p>
            <button className="secondary" onClick={onReview}>{t('Look back, one minute')}</button>
          </section>
        )}
      </div>
      </div>
    </>
  )
}

/** A goal at the end of its way: the person says whether that is it. */
function Reached({ goal, disabled, reload, onNotYet }: { goal: Goal; disabled: boolean; reload: () => Promise<void>; onNotYet: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save() {
    setBusy(true)
    setError('')
    try {
      await api.setReached(goal.id, true)
      await reload()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="notice stack" aria-label={t('Reached')}>
      <p>{t('{goal}: you are there! It can stay on your board and make room for the others.', { goal: goal.title })}</p>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy || disabled} onClick={() => void save()}>{t('I reached this goal')}</button>
      <button className="secondary" disabled={busy} onClick={onNotYet}>{t('Not yet')}</button>
    </section>
  )
}

/** Other photos each day, about the goals first. */
function bannerOf(goals: Goal[], now: Date): string[] {
  const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000)
  const pick = (names: string[], i: number) => names[(day + i) % names.length]!
  const own = goals.slice(0, 3).map((g, i) => pick(ideaFor(g).photos, i))
  const rest = ['sun', 'peony', 'latte', 'cove', 'roses', 'dusk', 'bouquet', 'wing', 'cocoa']
  return [...new Set([...own, ...rest.map((_, i) => pick(rest, i))])].slice(0, 6)
}

export const Energy = ({ level, onPick }: { level: Level; onPick: (level: Level) => void }) => (
  <div className="energy" role="group" aria-label={t('Your energy today')}>
    <p aria-hidden="true">{t('Your energy today')}</p>
    <div>{LEVELS.map((l, i) => <button key={l.level} aria-pressed={level === l.level} onClick={() => onPick(l.level)}><Dots n={i + 1} />{t(l.label)}</button>)}</div>
    <p className="soft" aria-live="polite">{t(LEVELS.find((l) => l.level === level)!.about)}</p>
  </div>
)

/** Opens the timer of a step, and shows how much is left while it runs. */
function TimerButton({ goal, onClick }: { goal: Goal; onClick: () => void }) {
  const now = useTimer()
  const timer = now?.goalId === goal.id ? now : undefined
  const left = useSecondsLeft(timer)
  const label = !timer ? t('Timer') : left > 0 ? t('{time} left', { time: clock(left) }) : t('Time is up')
  return <button className="act" data-on={timer !== undefined} aria-label={`${timer && left > 0 ? t('Timer is running') : label}: ${goal.title}`} onClick={onClick}>{label}</button>
}

const Dots = ({ n }: { n: number }) => <span className="dots" aria-hidden="true">{[1, 2, 3].map((i) => <i key={i} data-on={i <= n} />)}</span>

interface RowProps {
  title: string
  extra?: string // comes after it, on a day with much energy
  about?: string // the goal it belongs to
  name: string // for screen readers
  done: boolean
  disabled: boolean
  picture?: string
  color?: string
  save: (done: boolean) => Promise<void>
  action?: { label: string; name: string; danger?: boolean; run: () => Promise<void> }
  children?: ReactNode // more to do with it, before the action
}

/** One line of the list. The whole line can be tapped. */
export function Row({ title, extra, about, name, done, disabled, picture, color, save, action, children }: RowProps) {
  const [wanted, setWanted] = useState<boolean>() // while it is being saved
  const [acting, setActing] = useState(false)
  const [error, setError] = useState('')
  const busy = wanted !== undefined || acting

  async function run(work: () => Promise<void>) {
    setError('')
    try {
      await work()
    } catch (e) {
      setError(messageOf(e))
    }
  }
  async function toggle() {
    if (busy) return
    setWanted(!done)
    await run(() => save(!done))
    setWanted(undefined)
  }
  async function act() {
    if (busy || !action) return
    setActing(true)
    await run(action.run)
    setActing(false)
  }

  // The tick answers the finger at once, and goes away if saving fails.
  const on = wanted ?? done
  return (
    <li data-done={on} style={tinted(color)}>
      <button className="check" role="checkbox" aria-label={extra ? `${name}. ${t('Then: {step}', { step: extra })}` : name} aria-checked={on} aria-disabled={busy} disabled={disabled} onClick={toggle}>
        <i><Check /></i>
        <span><b>{title}</b>{extra && <em>{t('Then: {step}', { step: extra })}</em>}{about && <small>{about}</small>}</span>
      </button>
      {picture && <Photo src={picture} width="(min-width: 1000px) 320px, 45vw" />}
      {(action || children) && (
        <div className="acts">
          {children}
          {action && <button className={action.danger ? 'act danger' : 'act'} aria-label={action.name} aria-disabled={busy} disabled={disabled} onClick={act}>{action.label}</button>}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </li>
  )
}

/** Adds a to-do. Choosing a goal is optional, and only asked once something is typed. */
function AddTodo({ goals, disabled, onAdded }: { goals: Goal[]; disabled: boolean; onAdded: (todo: Todo) => void }) {
  const [title, setTitle] = useState('')
  const [goalId, setGoalId] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const id = useRef(crypto.randomUUID()) // the same for every try to save this one

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || disabled || !title.trim()) return
    setBusy(true)
    setError('')
    try {
      const todo = { id: id.current, title: title.trim(), goalId: goalId || null }
      await api.addTodo(todo)
      onAdded({ ...todo, done: false })
      id.current = crypto.randomUUID()
      setTitle('')
      setGoalId('')
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="add" onSubmit={submit}>
      <input className="text" aria-label={t('Add a to-do')} placeholder={t('Add a to-do')} maxLength={120} enterKeyHint="done" value={title} onChange={(e) => setTitle(e.target.value)} />
      {title.trim() && (
        <>
          <select className="text" aria-label={t('For which goal?')} value={goalId} onChange={(e) => setGoalId(e.target.value)}>
            <option value="">{t('No goal')}</option>
            {goals.map((g) => <option key={g.id} value={g.id}>{t('For: {goal}', { goal: g.title })}</option>)}
          </select>
          <button className="primary" disabled={busy || disabled}>{t('Add')}</button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </form>
  )
}
