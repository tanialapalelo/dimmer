import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { api, extraFor, messageOf, stepCount, stepFor, type Goal, type Level, type Todo } from '../lib/api'
import { LEVELS, energyToday, setEnergy } from '../lib/energy'
import { dateOf } from '../lib/month'
import { colorsOf, ideaFor } from '../lib/ideas'
import { tinted } from '../lib/tinted'
import { pictureOf, picturesOf } from '../lib/photos'
import { checkInDue, looksReached } from '../lib/progress'
import { finishOf, keepNotYet, notYetGoals } from '../lib/saved'
import { clock, useSecondsLeft, useTimer } from '../lib/timer'
import { Banner } from './Banner'
import { OnBreak } from './Break'
import { Check } from './Icons'
import { InstallNotice } from './InstallApp'
import { Note } from './Note'
import { Photo } from './Photo'
import { Reminders } from './Reminders'
import { Streak } from './Streak'
import { locale, t } from '../lib/words'

interface Props {
  goals: Goal[]
  todos: Todo[]
  link?: 'checking' | 'offline' // the goals may have changed since they were saved here
  pushKey: string
  onStep: (id: string, done: boolean, step: string) => void // after a goal's step was saved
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
  const [notYet, setNotYet] = useState(notYetGoals)

  const now = new Date()
  const today = dateOf(now)
  const pictures = picturesOf(goals)
  const colors = colorsOf(goals)
  const isPlanned = (g: Goal) => g.doneToday || g.week.some((d) => d.date === today)
  const planned = goals.filter(isPlanned)
  const others = goals.filter((g) => !isPlanned(g) && !g.reached)
  const resting = breakUntil >= today // both like "2027-01-05"
  const yesterday = dateOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))
  const before = goals.filter((g) => g.yesterday)
  const missed = before.some((g) => !g.yesterday!.done)
  // A board saved last week doesn't know this week's days.
  const monday = dateOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)))
  const noPlan = link !== undefined && !goals.some((g) => g.doneToday || g.week.some((d) => d.date >= monday))
  const all = planned.length + todos.length
  const done = planned.filter((g) => g.doneToday).length + todos.filter((item) => item.done).length

  const step = (g: Goal) => {
    const title = g.doneToday && g.doneStep ? g.doneStep : stepFor(g, level)
    return (
      <Row key={g.id} title={title} extra={g.doneToday ? undefined : extraFor(g, level)} about={g.doneToday ? t('{goal}, {steps} so far', { goal: g.title, steps: stepCount(g.steps) }) : g.title} name={`${title}, ${g.title}`}
        done={g.doneToday} disabled={checking} picture={pictureOf(g, pictures)} color={colors.get(g.id)}
        save={async (on) => {
          await (on ? api.markDone(g.id, level, level === 'low' ? undefined : g.next?.id) : api.undoDone(g.id))
          onStep(g.id, on, title)
        }}
        action={planned.includes(g) && !g.doneToday ? { label: t('Not today'), name: `${t('Not today')}: ${g.title}`, run: async () => { await api.notToday(g.id); await reload() } } : undefined}>
        {g.doneToday ? <Note goal={g} day={today} disabled={checking} onSaved={(note) => onNote(g.id, note, today)} /> : <TimerButton goal={g} onClick={() => onFocus(g.id)} />}
      </Row>
    )
  }
  const lateStep = (g: Goal) => {
    const { done, step } = g.yesterday!
    const title = done ? step : stepFor(g, 'medium')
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
        action={{ label: t('Remove'), name: `${t('Remove')}: ${item.title}`, run: async () => { await api.deleteTodo(item.id); onTodos((old) => old.filter((o) => o.id !== item.id)) } }} />
    )
  }

  return (
    <>
      <Banner of="today" names={bannerOf(goals, now)}>
        <h1>{now.toLocaleDateString(locale(), { weekday: 'long' })}</h1>
        <p>{all === 0 ? now.toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) : done === all ? t('Everything is done') : t('{done} of {all} done', { done, all })}</p>
      </Banner>
      <div className="day">
      <div className="today">
        <Energy level={level} onPick={(l) => { setLevel(l); setEnergy(l) }} />
        {resting && <OnBreak until={breakUntil} disabled={checking} onChange={onBreak} />}
        {goals.filter((g) => looksReached(g) && !notYet.includes(finishOf(g))).map((g) => <Reached key={g.id} goal={g} disabled={checking} reload={reload} onNotYet={() => setNotYet(keepNotYet(finishOf(g)))} />)}
        {planned.length === 0 && !resting && (
          <p className="soft">{noPlan ? checking ? t('Your plan for this week is on its way.') : t('Your plan for this week comes when you are online.') : t('No goal is planned today. Rest, or add something small.')}</p>
        )}
        {all > 0 && <ul className="todos" aria-label={t('To do today')}>{planned.map(step)}{todos.map(todo)}</ul>}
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
      <div className="beside">
        <Streak goals={goals} today={now} onBreak={resting} disabled={checking} onChange={onBreak} />
        <div className="notices">
          <Reminders pushKey={pushKey}><InstallNotice /></Reminders>
          {!resting && checkInDue(goals) && (
            <section className="notice stack" aria-label={t('Check-in')}>
              <p>{t('It has been a week. Are you closer?')}</p>
              <button className="secondary" onClick={onReview}>{t('Look back, one minute')}</button>
            </section>
          )}
        </div>
        <Week goals={goals.filter((g) => g.week.length > 0)} today={now} pictures={pictures} />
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
  action?: { label: string; name: string; run: () => Promise<void> }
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
          {action && <button className="act" aria-label={action.name} aria-disabled={busy} disabled={disabled} onClick={act}>{action.label}</button>}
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

/** The seven days, as Dimmer planned them. */
function Week({ goals, today, pictures }: { goals: Goal[]; today: Date; pictures: Map<string, string[]> }) {
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7))
  const days = Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i))
    // Days that passed without a step need no room.
    .filter((day) => dateOf(day) >= dateOf(today) || goals.some((g) => g.week.some((d) => d.date === dateOf(day))))
  return (
    <section className="week" aria-label={t('This week')}>
      <h2>{t('This week')}</h2>
      <ol>
        {days.map((day) => {
          const date = dateOf(day)
          const steps = goals.flatMap((goal) => goal.week.filter((d) => d.date === date).map((d) => ({ goal, done: d.done || (goal.doneToday && date === dateOf(today)) })))
          return (
            <li key={date} aria-current={date === dateOf(today) ? 'date' : undefined}>
              <h3>{day.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric' })}</h3>
              {steps.length === 0 && <p className="soft">{t('free')}</p>}
              {steps.map(({ goal, done }) => (
                <div key={goal.id} data-done={done}>
                  <Photo src={pictureOf(goal, pictures)} width="(min-width: 1000px) 200px, 40vw" loading="lazy" />
                  <p>{goal.title}{done && <span className="sr-only">, {t('done')}</span>}</p>
                  {done && <Check />}
                </div>
              ))}
            </li>
          )
        })}
      </ol>
      <p className="soft">{t('Dimmer picks the days. A step you skip moves to a freer day, and a full week is never carried over.')}</p>
    </section>
  )
}
