import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { ApiError, api, messageOf, photoUrl, stepCount, type Goal, type GoalInput, type Kind } from '../lib/api'
import { Banner } from './Banner'
import { Money } from './Currency'
import { Days } from './Days'
import { Deadline } from './Deadline'
import { Photo } from './Photo'
import { Steps } from './Steps'
import { TEMPLATES, ideaFor } from '../lib/ideas'
import { sameTitle } from '../lib/catalog'
import { hasSteps } from '../lib/counts'
import { currency, isCurrency, setCurrency } from '../lib/currency'
import { guess } from '../lib/kinds'
import { ready } from '../lib/photos'
import { tinted } from '../lib/tinted'
import { shrinkPhoto } from '../lib/photo'
import { amount, boardYear, readNumber, stepsIn, written } from '../lib/progress'
import { usualDays } from '../lib/spread'
import { inputOf, keepFinished, stepsFrom, stepsOf, withDates, type Step } from '../lib/steps'
import { t, type Text } from '../lib/words'

const EMPTY: GoalInput = { kind: 'habit', title: '', why: '', line: '', stepLow: '', stepMedium: '', stepFull: '', perWeek: 3, days: [], deadline: null, start: null, target: null, unit: '', topic: '' }

/** The kinds of goals, each explained with an example. */
const KINDS: [Kind, Text, Text][] = [
  ['habit', 'Do it every week', 'Like: go for a run on Monday and Thursday'],
  ['project', 'Finish it step by step', 'Like: get a passport. 1. Collect the documents, 2. Book an appointment, 3. Pick it up'],
  ['number', 'Reach a number', 'Like: save for a trip, or read 12 books'],
]

/** The unit of an idea; money is the money of this person. */
const unitOf = (unit = '') => (isCurrency(unit) ? currency() : unit)
/** What Dimmer writes for you, until you write something yourself. */
type Filled = 'line' | 'stepLow' | 'stepMedium' | 'stepFull' | 'unit'

interface Props {
  heading: string
  title?: string // what a new goal starts with
  ai: boolean // whether AI can plan it
  goal?: Goal
  goals: Goal[] // all of them, because they share the week
  breakUntil: string
  onSaved: () => Promise<void>
  onCancel?: () => void
}

export function GoalForm({ heading, title: startTitle = '', ai, goal, goals, breakUntil, onSaved, onCancel }: Props) {
  const [input, setInput] = useState<GoalInput>(() => {
    if (!goal) return EMPTY
    const { kind, title, why, line, stepLow, stepMedium, stepFull, perWeek, days, deadline, start, target, unit, topic } = goal
    return { kind, title, why, line, stepLow, stepMedium, stepFull, perWeek, days, deadline, start, target, unit, topic }
  })
  const [own, setOwn] = useState<Partial<Record<Filled | 'kind' | 'deadline' | 'steps' | 'target' | 'perWeek', boolean>>>({}) // what the person wrote or chose
  const [numbers, setNumbers] = useState({ start: written(goal?.start ?? null), target: written(goal?.target ?? null), now: written(goal?.kind === 'number' ? goal.value ?? goal.start : null) })
  const [steps, setSteps] = useState<Step[]>(() => stepsFrom(goal?.pieces ?? []))
  const [photo, setPhoto] = useState<Blob>()
  const [preview, setPreview] = useState<string>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [planning, setPlanning] = useState(false)
  const [planned, setPlanned] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const latestPick = useRef(0)
  const [asking, setAsking] = useState(false)
  // Set once the goal exists, so a retry after a failed photo never makes a second goal.
  const savedId = useRef(goal?.id)
  const key = useRef(crypto.randomUUID()) // the same for every try to save this goal
  const form = useRef<HTMLFormElement>(null)

  // What was typed in the search box is the name already.
  useEffect(() => { if (!goal && startTitle) name(startTitle.slice(0, 80)) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  function set<K extends keyof GoalInput>(key: K, value: GoalInput[K]) {
    setInput((old) => ({ ...old, [key]: value }))
  }

  // A new goal gets a kind, a sentence and steps that fit its name; anything typed or chosen by hand stays.
  function name(title: string) {
    if (goal) return set('title', title)
    const idea = ideaFor({ title })
    const found = guess(title)
    const kind = own.kind ? input.kind : found.kind
    const fill = (key: Filled, text: string) => (own[key] ? {} : { [key]: title.trim() ? text : '' })
    setInput((old) => ({
      ...old, title, kind, topic: planned ? old.topic : '',
      ...fill('line', idea.line), ...fill('stepLow', idea.low), ...fill('stepMedium', idea.medium), ...fill('stepFull', idea.full), ...fill('unit', found.unit ?? unitOf(idea.unit)),
      ...(own.deadline ? {} : { deadline: deadlineFor(kind) }), ...(own.perWeek ? {} : { perWeek: found.perWeek ?? perWeekFor(kind) }),
    }))
    if (!own.target) setNumbers((old) => ({ ...old, target: written(found.amount ?? null) }))
    if (!own.steps) setSteps(stepsOf(idea.steps))
  }
  function choose(kind: Kind) {
    setOwn((old) => ({ ...old, kind: true }))
    setInput((old) => ({ ...old, kind, deadline: goal && kind === goal.kind ? goal.deadline : kind === 'habit' ? null : own.deadline || old.deadline ? old.deadline : goal?.deadline ?? deadlineFor(kind), perWeek: own.perWeek || goal ? old.perWeek : guess(old.title).perWeek ?? perWeekFor(kind) }))
    // A goal that becomes another kind gets a start for it, like a new one.
    const idea = ideaFor(input)
    if (!steps.some((s) => s.title)) setSteps(stepsOf(idea.steps))
    if (kind === 'habit' && !input.stepMedium) setInput((old) => ({ ...old, stepLow: old.stepLow || idea.low, stepMedium: idea.medium, stepFull: old.stepFull || idea.full }))
    if (kind === 'number' && !input.unit) set('unit', unitOf(idea.unit))
  }
  // AI only fills in the form. Nothing is saved until the person saves the goal.
  async function plan() {
    if (planning || busy) return
    if (!input.title.trim()) return explain(t('Name your goal.'), 'title')
    setPlanning(true)
    setError('')
    try {
      const p = await api.plan({ title: input.title, deadline: input.deadline ?? '', perWeek: Math.max(1, input.perWeek) })
      setInput((old) => ({ ...old, topic: p.topic, stepLow: p.stepLow, stepMedium: p.stepMedium, stepFull: p.stepFull, ...(goal ? {} : { line: p.line, unit: p.unit }), ...(!goal && !own.kind && p.hasNumber && { kind: 'number' as const }) }))
      setOwn((old) => ({ ...old, line: true, stepLow: true, stepMedium: true, stepFull: true, unit: true, steps: true, target: true }))
      setSteps((old) => keepFinished(goal ? old : [], stepsOf(p.pieces.map((s) => s.title))))
      if (!goal) setNumbers(p.hasNumber ? { start: written(p.start), target: written(p.target), now: '' } : { start: '', target: '', now: '' })
      setPlanned(true)
    } catch (e) {
      explain(messageOf(e), e instanceof ApiError ? e.field : undefined)
    } finally {
      setPlanning(false)
    }
  }

  function explain(message: string, field?: string) {
    setError(message)
    form.current?.querySelector<HTMLElement>(`[name="${field}"]`)?.focus()
  }

  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // so the same photo can be picked again
    if (!file) return
    const pick = ++latestPick.current
    setError('')
    setPreparing(true)
    try {
      const small = await shrinkPhoto(file)
      if (pick !== latestPick.current) return // a newer photo was picked meanwhile
      setPhoto(small)
      setPreview(URL.createObjectURL(small))
    } catch {
      if (pick === latestPick.current) setError(t("That photo couldn't be opened. Try a JPEG or PNG."))
    } finally {
      if (pick === latestPick.current) setPreparing(false)
    }
  }

  const { kind } = input
  const rests = goal !== undefined && input.perWeek === 0
  // The other goals already have their days; the ones that matter more come first.
  const place = goal ? goals.findIndex((g) => g.id === goal.id) : goals.length
  const chosen = usualDays(Math.max(1, input.perWeek), goals.slice(0, place).filter((g) => !g.reached).map((g) => g.usual))
  // What the server chose for this goal is known; only another number of days changes it.
  const usual = goal && !input.days.length && goal.usual.length === input.perWeek && !goal.days.length ? goal.usual : chosen
  const days = input.days.length ? input.days : usual
  const dated = withDates(steps, { goal, deadline: input.deadline, others: goals.filter((g) => g.id !== goal?.id), breakUntil })
  // What another kind doesn't use. Steps stay saved, so nobody loses them by trying a kind.
  const away: string[] = []
  if (goal && kind !== 'project' && stepsIn(goal).length) away.push(t('Its {steps} are put away, not deleted. Choose "Finish it step by step" to see them again.', { steps: stepCount(stepsIn(goal).length) }))
  if (goal?.kind === 'number' && kind !== 'number' && goal.target !== null) away.push(t('Dimmer stops counting towards {target}.', { target: amount(goal.target, goal.unit) }))
  if (goal?.deadline && goal.kind !== 'habit' && kind === 'habit') away.push(t('It goes on every week, so it has no end date.'))

  function problem(): [Text, string] | undefined {
    if (!input.title.trim()) return ['Name your goal.', 'title']
    if (!goal && !savedId.current && goals.some((g) => !g.reached && sameTitle(g.title, input.title))) return ['You already have this goal. Give it another name, or change the one you have.', 'title']
    if (kind === 'habit' && !input.stepMedium.trim()) return ['Fill in what you do.', 'stepMedium']
    if (kind === 'habit' && !input.stepLow.trim()) return ['Add a small step for low days.', 'stepLow']
    if (kind === 'project' && inputOf(steps).every((s) => s.heading)) return ['Add a step.', 'pieces']
    if (kind === 'number' && readNumber(numbers.target) === undefined) return ['Fill in the number you want to reach.', 'target']
    if (kind === 'number' && readNumber(numbers.start || '0') === undefined) return [goal ? 'Fill in where you started.' : 'Fill in where you are now.', 'start']
    if (kind === 'number' && goal?.kind === 'number' && readNumber(numbers.now) === undefined) return ['Fill in where you are now.', 'now']
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || preparing || planning) return
    const wrong = problem()
    if (wrong) return explain(t(wrong[0]), wrong[1])
    const number = kind === 'number' ? { start: readNumber(numbers.start || '0')!, target: readNumber(numbers.target)!, ...(hasSteps(input.unit) || goal ? {} : { stepLow: '', stepMedium: '', stepFull: '' }) } : { start: null, target: null, unit: '' }
    const complete = { ...input, stepFull: input.stepFull.trim() || input.stepMedium, ...number, days: kind === 'project' || rests ? [] : input.days }
    const pieces = inputOf(steps)
    const changed = JSON.stringify(pieces) !== JSON.stringify(inputOf(stepsFrom(goal?.pieces ?? [])))
    await run(async () => {
      if (savedId.current) await api.updateGoal(savedId.current, complete)
      else savedId.current = (await api.createGoal({ ...complete, key: key.current })).id
      if (kind === 'project' && changed) await api.setPieces(savedId.current, pieces)
      const now = readNumber(numbers.now)
      if (kind === 'number' && goal?.kind === 'number' && now !== undefined && now !== (goal.value ?? goal.start)) await api.checkIn([{ goalId: goal.id, value: now }])
      if (photo) await api.setPhoto(savedId.current, photo)
      await onSaved()
    })
  }

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      explain(messageOf(e), e instanceof ApiError ? e.field : undefined)
    } finally {
      setBusy(false)
    }
  }

  const named = goal !== undefined || input.title.trim() !== ''
  const idea = ideaFor(input)
  const photoShown = preview ?? (goal?.photoVersion ? photoUrl(goal) : undefined)
  const text = (key: 'why' | Filled, max: number, placeholder: string) => ({
    name: key, value: input[key], maxLength: max, placeholder,
    onChange: (e: ChangeEvent<HTMLInputElement>) => { set(key, e.target.value); setOwn((old) => ({ ...old, [key]: true })) },
  })
  const [start, target] = [readNumber(numbers.start || '0'), readNumber(numbers.target)]

  return (
    <>
    <Banner of="form" names={named ? [...new Set([...idea.photos, 'satin', 'dusk'])].slice(0, 6) : undefined}><h1>{heading}</h1></Banner>
    <form className="goal-form" tabIndex={-1} ref={form} onSubmit={submit} noValidate>
      <fieldset className="all" disabled={planning}>{/* so an answer never replaces what was typed meanwhile */}
      <label className="field title">{goal ? t('Goal') : t('What do you want?')}<input name="title" value={input.title} maxLength={80} placeholder={t('Save money, run 10K, read more')} onChange={(e) => name(e.target.value)} /></label>
      {!named && (
        <section className="stack">
          <p>{t('Write your own, or start with an idea.')}</p>
          <ul className="tiles" aria-label={t('Ideas')}>
            {TEMPLATES.map((topic) => {
              const { title, color, photos } = ideaFor({ title: '', topic })
              return <li key={topic} style={tinted(color)}><button type="button" onClick={() => { name(title); form.current?.focus(); window.scrollTo(0, 0) }}><Photo src={ready(photos[0]!)} width="(min-width: 800px) 280px, 45vw" /><b>{title}</b></button></li>
            })}
          </ul>
        </section>
      )}
      {named && (
        <div className="parts" style={tinted(idea.color)}>
          <label className="face">
            {photoShown ? <img src={photoShown} alt="" /> : <Photo src={ready(idea.photos[0]!)} width="(min-width: 1000px) 380px, 100vw" />}
            <b>{input.line || input.title}</b>
            <span>{preparing ? t('Preparing photo…') : photoShown ? t('Change photo') : t('Use my own photo')}</span>
            <input type="file" accept="image/*" title="" aria-label={t('Photo')} onChange={choosePhoto} />
          </label>

          <div className="plan">
            <fieldset className="wide">
              <legend>{t('What kind of goal is it?')}</legend>
              <div className="kinds">
                {KINDS.map(([k, label, example]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => choose(k)}><b>{t(label)}</b><small>{t(example)}</small></button>)}
              </div>
              <div role="status">{away.length > 0 && <p className="soft away">{away.join(' ')}</p>}</div>
            </fieldset>

            {kind === 'habit' && (
              <>
                <div className="stack box">
                  <label className="field">{t('What I do')}<input {...text('stepMedium', 120, t('Run 3 km'))} /></label>
                  <label className="field">{t('On a low energy day')}<input {...text('stepLow', 120, t('Walk for 10 minutes'))} /></label>
                  <label className="field">{t('On a high energy day')}<input {...text('stepFull', 120, t('Run 5 km'))} /></label>
                </div>
                <div className="stack box">
                  {rests ? <p>{t('It rests: it stays on your board, without days in your week.')}</p> : <Days legend={t('On which days?')} days={days} own={input.days.length > 0} onChange={pickDays} />}
                  {goal?.kind === 'habit' && goal.deadline && <Deadline value={input.deadline} onChange={(d) => set('deadline', d)} />}
                </div>
              </>
            )}
            {kind === 'number' && (
              <>
                <div className="stack box">
                  <div className="three">
                    <label className="field">{t('How much?')}<input inputMode="decimal" name="target" value={numbers.target} onChange={(e) => { setNumbers({ ...numbers, target: e.target.value }); setOwn((old) => ({ ...old, target: true })) }} /></label>
                    <label className="field">{t('Unit')}<input {...text('unit', 12, t('USD, km'))} /></label>
                    <label className="field">{goal ? t('Started at') : t('I have now')}<input inputMode="decimal" name="start" placeholder="0" value={numbers.start} onChange={(e) => setNumbers({ ...numbers, start: e.target.value })} /></label>
                  </div>
                  {isCurrency(input.unit) && <Money value={input.unit} onPick={(next) => { setCurrency(next); setOwn((old) => ({ ...old, unit: true })); set('unit', next) }} />}
                  {goal?.kind === 'number' && <label className="field">{t('I have now')}<input inputMode="decimal" name="now" value={numbers.now} onChange={(e) => setNumbers({ ...numbers, now: e.target.value })} /></label>}
                  {target !== undefined && start !== undefined && <p className="soft">{t('From {from} to {to}.', { from: amount(start, ''), to: amount(target, input.unit) })} {t('On Today you fill in what you added, and Dimmer counts.')}</p>}
                  {goal && !rests && <Days legend={t('When do you want to add to it?')} days={days} own={input.days.length > 0} onChange={pickDays} />}
                </div>
                <div className="stack box"><Deadline value={input.deadline} onChange={pickDeadline} /></div>
                {hasSteps(input.unit) && (
                  <div className="stack box wide">
                    <p className="soft">{t('What to do on a day, if you like. You tick it on Today, and add one when you finish it.')}</p>
                    <label className="field">{t('What I do')}<input {...text('stepMedium', 120, idea.medium)} /></label>
                    <label className="field">{t('On a low energy day')}<input {...text('stepLow', 120, idea.low)} /></label>
                    <label className="field">{t('On a high energy day')}<input {...text('stepFull', 120, idea.full)} /></label>
                  </div>
                )}
              </>
            )}
            {kind === 'project' && <div className="stack box wide"><Deadline value={input.deadline} onChange={pickDeadline} /></div>}
            {kind === 'project' && (
              <section className="stack box wide">
                <h2>{t('Steps')}</h2>
                <p className="soft">{t('Dimmer shows you one at a time. Tap a date to change it: a date you chose stays, and the others move along.')}</p>
                <Steps steps={dated} dated onChange={(change) => { setSteps(change); setOwn((old) => ({ ...old, steps: true })) }} />
              </section>
            )}

            {goal && (
              <div className="wide">
                <button type="button" className="secondary" aria-pressed={rests} onClick={() => set('perWeek', rests ? goal.perWeek || perWeekFor(kind) : 0)}>{rests ? t('Take it up again') : t('Let it rest')}</button>
                {rests && kind !== 'habit' && <p className="soft">{t('It rests: it stays on your board, without days in your week.')}</p>}
              </div>
            )}
            {ai && (
              <section className="stack wide">
                <button type="button" className="secondary" disabled={planning || busy} onClick={() => void plan()}>{planning ? t('Making your plan…') : planned ? t('Make another plan') : t('Plan it with AI')}</button>
                <p className="soft" role="status">{planning ? t('This can take half a minute.') : planned ? goal ? t("Here is a plan. Steps you finished are kept. Change what doesn't fit, then save.") : t("Here is a plan. Change what doesn't fit, then save.") : t("It breaks your goal into small steps, and you check them first. The goal's name, date and times a week are sent to Claude, made by Anthropic.")}</p>
              </section>
            )}
          </div>

          <div className="stack box says">
            <label className="field">{t('Sentence on your board')}<input {...text('line', 60, t('I finish what I start.'))} /></label>
            <label className="field">{t('Why it matters, if you like')}<input {...text('why', 200, t('To feel strong again'))} /></label>
          </div>
        </div>
      )}
      </fieldset>

      <div className="save">
        {error && <p role="alert">{error}</p>}
        {named && <button className="primary" disabled={busy || preparing || planning}>{t('Save goal')}</button>}
        {onCancel && <button type="button" className="secondary" onClick={onCancel}>{t('Cancel')}</button>}
      </div>
      {goal && !asking && <button type="button" className="plain danger" onClick={() => setAsking(true)}>{t('Delete goal')}</button>}
      {goal && asking && (
        <button type="button" className="primary danger" disabled={busy} onClick={() => run(async () => { await api.deleteGoal(goal.id); await onSaved() })}>
          {t('Delete {goal} and its {steps}', { goal: goal.title, steps: stepCount(goal.steps) })}
        </button>
      )}
    </form>
    </>
  )

  function pickDays(next: number[]) {
    // Without days Dimmer chooses as many as there were.
    setInput((old) => ({ ...old, days: next, perWeek: next.length || old.perWeek }))
    setOwn((old) => ({ ...old, perWeek: true }))
  }
  function pickDeadline(deadline: string | null) {
    set('deadline', deadline)
    setOwn((old) => ({ ...old, deadline: true }))
  }
}

/** Only a goal with an end asks for a date. */
const deadlineFor = (kind: Kind) => (kind === 'habit' ? null : `${boardYear()}-12-31`)
/** How often a new goal comes. An amount is something for once a week. */
const perWeekFor = (kind: Kind) => (kind === 'number' ? 1 : 3)
