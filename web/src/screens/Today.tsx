import { useRef, useState, type FormEvent } from 'react'
import { ACTIVE, api, extraFor, messageOf, stepCount, stepFor, type Goal, type Level, type Todo } from '../lib/api'
import { LEVELS, energyToday, setEnergy } from '../lib/energy'
import { dateOf } from '../lib/month'
import { colorsOf, ideaFor } from '../lib/ideas'
import { tinted } from '../lib/tinted'
import { pictureOf, picturesOf } from '../lib/photos'
import { checkInDue } from '../lib/progress'
import { Banner } from './Banner'
import { Check } from './Icons'
import { InstallNotice } from './InstallApp'
import { Photo } from './Photo'
import { Reminders } from './Reminders'
import { Streak } from './Streak'

interface Props {
  goals: Goal[]
  todos: Todo[]
  link?: 'checking' | 'offline' // the goals may have changed since they were saved here
  pushKey: string
  onStep: (id: string, done: boolean, step: string) => void // after a goal's step was saved
  onTodos: (change: (old: Todo[]) => Todo[]) => void // after a to-do was saved
  reload: () => Promise<void>
  onReview: () => void
}

/** Today's list: one step for each goal that Dimmer planned, and what you added yourself. */
export function Today({ goals, todos, link, pushKey, onStep, onTodos, reload, onReview }: Props) {
  const checking = link === 'checking'
  const [level, setLevel] = useState<Level>(energyToday)
  const [more, setMore] = useState(false)

  const now = new Date()
  const today = dateOf(now)
  const pictures = picturesOf(goals)
  const colors = colorsOf(goals)
  const isPlanned = (g: Goal) => g.doneToday || g.week.some((d) => d.date === today)
  const planned = goals.filter(isPlanned)
  const others = goals.filter((g) => !isPlanned(g))
  // A board saved last week doesn't know this week's days.
  const monday = dateOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)))
  const noPlan = link !== undefined && !goals.some((g) => g.doneToday || g.week.some((d) => d.date >= monday))
  const all = planned.length + todos.length
  const done = planned.filter((g) => g.doneToday).length + todos.filter((t) => t.done).length

  const step = (g: Goal) => {
    const title = g.doneToday && g.doneStep ? g.doneStep : stepFor(g, level)
    return (
      <Row key={g.id} title={title} extra={g.doneToday ? undefined : extraFor(g, level)} about={g.doneToday ? `${g.title}, ${stepCount(g.steps)} so far` : g.title} name={`${title}, ${g.title}`}
        done={g.doneToday} disabled={checking} picture={pictureOf(g, pictures)} color={colors.get(g.id)}
        save={async (on) => {
          await (on ? api.markDone(g.id, level, level === 'low' ? undefined : g.next?.id) : api.undoDone(g.id))
          onStep(g.id, on, title)
        }}
        action={planned.includes(g) && !g.doneToday ? { label: 'Not today', name: `Not today: ${g.title}`, run: async () => { await api.notToday(g.id); await reload() } } : undefined} />
    )
  }
  const todo = (t: Todo) => {
    const goal = goals.find((g) => g.id === t.goalId)
    return (
      <Row key={t.id} title={t.title} about={goal?.title} name={goal ? `${t.title}, ${goal.title}` : t.title} done={t.done} disabled={checking}
        picture={goal && pictureOf(goal, pictures)} color={goal && colors.get(goal.id)}
        save={async (on) => { await api.tickTodo(t.id, on); onTodos((old) => old.map((o) => (o.id === t.id ? { ...o, done: on } : o))) }}
        action={{ label: 'Remove', name: `Remove: ${t.title}`, run: async () => { await api.deleteTodo(t.id); onTodos((old) => old.filter((o) => o.id !== t.id)) } }} />
    )
  }

  return (
    <>
      <Banner of="today" names={bannerOf(goals, now)}>
        <h1>{now.toLocaleDateString('en-GB', { weekday: 'long' })}</h1>
        <p>{all === 0 ? now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) : done === all ? 'Everything is done' : `${done} of ${all} done`}</p>
      </Banner>
      <div className="day">
      <div className="today">
        <div className="energy" role="group" aria-label="Your energy today">
          <p aria-hidden="true">Your energy today</p>
          <div>{LEVELS.map((l) => <button key={l.level} aria-pressed={level === l.level} onClick={() => { setLevel(l.level); setEnergy(l.level) }}><Dots n={LEVELS.indexOf(l) + 1} />{l.label}</button>)}</div>
          <p className="soft" aria-live="polite">{LEVELS.find((l) => l.level === level)!.about}</p>
        </div>
        {planned.length === 0 && (
          <p className="soft">{noPlan ? `Your plan for this week ${checking ? 'is on its way.' : 'comes when you are online.'}` : 'No goal is planned today. Rest, or add something small.'}</p>
        )}
        {all > 0 && <ul className="todos" aria-label="To do today">{planned.map(step)}{todos.map(todo)}</ul>}
        <AddTodo goals={goals} disabled={checking} onAdded={(t) => onTodos((old) => [...old.filter((o) => o.id !== t.id), t])} />
        {others.length > 0 && (
          <section>
            <button className="more" aria-expanded={more} onClick={() => setMore(!more)}>Do something extra</button>
            {more && <ul className="todos" aria-label="Not planned today">{others.map(step)}</ul>}
          </section>
        )}
      </div>
      <div className="beside">
        <Streak goals={goals} today={now} />
        <div className="notices">
          <Reminders pushKey={pushKey}><InstallNotice /></Reminders>
          {checkInDue(goals) && (
            <section className="notice stack" aria-label="Check-in">
              <p>It has been a week. Are you closer?</p>
              <button className="secondary" onClick={onReview}>Look back, one minute</button>
            </section>
          )}
        </div>
        <Week goals={goals.slice(0, ACTIVE)} today={now} pictures={pictures} />
      </div>
      </div>
    </>
  )
}

/** Other photos each day, about the goals first. */
function bannerOf(goals: Goal[], now: Date): string[] {
  const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000)
  const pick = (names: string[], i: number) => names[(day + i) % names.length]!
  const own = goals.slice(0, ACTIVE).map((g, i) => pick(ideaFor(g).photos, i))
  const rest = ['sun', 'peony', 'latte', 'cove', 'roses', 'dusk', 'bouquet', 'wing', 'cocoa']
  return [...new Set([...own, ...rest.map((_, i) => pick(rest, i))])].slice(0, 6)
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
}

/** One line of the list. The whole line can be tapped. */
function Row({ title, extra, about, name, done, disabled, picture, color, save, action }: RowProps) {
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
      <button className="check" role="checkbox" aria-label={extra ? `${name}. Then: ${extra}` : name} aria-checked={on} aria-disabled={busy} disabled={disabled} onClick={toggle}>
        <i><Check /></i>
        <span><b>{title}</b>{extra && <em>Then: {extra}</em>}{about && <small>{about}</small>}</span>
      </button>
      {action && <button className="act" aria-label={action.name} aria-disabled={busy} disabled={disabled} onClick={act}>{action.label}</button>}
      {picture && <Photo src={picture} width="(min-width: 1000px) 320px, 45vw" />}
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
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="add" onSubmit={submit}>
      <input className="text" aria-label="Add a to-do" placeholder="Add a to-do" maxLength={120} enterKeyHint="done" value={title} onChange={(e) => setTitle(e.target.value)} />
      {title.trim() && (
        <>
          <select className="text" aria-label="For which goal?" value={goalId} onChange={(e) => setGoalId(e.target.value)}>
            <option value="">No goal</option>
            {goals.map((g) => <option key={g.id} value={g.id}>For: {g.title}</option>)}
          </select>
          <button className="primary" disabled={busy || disabled}>Add</button>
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
    <section className="week" aria-label="This week">
      <h2>This week</h2>
      <ol>
        {days.map((day) => {
          const date = dateOf(day)
          const steps = goals.flatMap((goal) => goal.week.filter((d) => d.date === date).map((d) => ({ goal, done: d.done || (goal.doneToday && date === dateOf(today)) })))
          return (
            <li key={date} aria-current={date === dateOf(today) ? 'date' : undefined}>
              <h3>{day.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })}</h3>
              {steps.length === 0 && <p className="soft">free</p>}
              {steps.map(({ goal, done }) => (
                <div key={goal.id} data-done={done}>
                  <Photo src={pictureOf(goal, pictures)} width="(min-width: 1000px) 200px, 40vw" loading="lazy" />
                  <p>{goal.title}{done && <span className="sr-only">, done</span>}</p>
                  {done && <Check />}
                </div>
              ))}
            </li>
          )
        })}
      </ol>
      <p className="soft">Dimmer picks the days. A step you skip moves to a freer day, and a full week is never carried over.</p>
    </section>
  )
}
