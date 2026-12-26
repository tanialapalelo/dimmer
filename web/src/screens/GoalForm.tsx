import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { ApiError, api, messageOf, photoUrl, stepCount, type Goal, type GoalInput } from '../lib/api'
import { Banner } from './Banner'
import { TEMPLATES, ideaFor, known } from '../lib/ideas'
import { keepFinished, readOutline, writeOutline } from '../lib/outline'
import { shrinkPhoto } from '../lib/photo'
import { amount, boardYear, readNumber, written } from '../lib/progress'
import { t, type Text } from '../lib/words'

const EMPTY: GoalInput = { title: '', why: '', line: '', stepLow: '', stepMedium: '', stepFull: '', perWeek: 3, deadline: null, start: null, target: null, unit: '', topic: '' }
const REQUIRED: [keyof GoalInput, Text][] = [
  ['title', 'Name your goal.'],
  ['stepMedium', 'Add a step.'],
  ['stepLow', 'Add a small step for low days.'],
]

/** What Dimmer writes for you, until you write something yourself. */
type Filled = 'line' | 'stepLow' | 'stepMedium' | 'stepFull'

interface Props {
  heading: string
  ai: boolean // whether AI can plan it
  goal?: Goal
  onSaved: () => Promise<void>
  onCancel?: () => void
}

export function GoalForm({ heading, ai, goal, onSaved, onCancel }: Props) {
  const [input, setInput] = useState<GoalInput>(() => {
    if (!goal) return { ...EMPTY, deadline: `${boardYear()}-12-31` }
    const { title, why, line, stepLow, stepMedium, stepFull, perWeek, deadline, start, target, unit, topic } = goal
    return { title, why, line, stepLow, stepMedium, stepFull, perWeek, deadline, start, target, unit, topic }
  })
  const [own, setOwn] = useState<Partial<Record<Filled, boolean>>>({}) // words the person wrote
  const [counted, setCounted] = useState(goal ? goal.target !== null : false)
  const [numbers, setNumbers] = useState({ start: written(goal?.start ?? null), target: written(goal?.target ?? null) })
  const before = goal ? writeOutline(goal.pieces.map((p) => ({ title: p.title, pieces: p.pieces.map((s) => s.title) }))) : ''
  const [outline, setOutline] = useState(before)
  const [ownOutline, setOwnOutline] = useState(false)
  const [photo, setPhoto] = useState<Blob>()
  const [preview, setPreview] = useState<string>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [planning, setPlanning] = useState(false)
  const [planned, setPlanned] = useState(false)
  const [preparing, setPreparing] = useState(false)
  // The part Dimmer fills in stays closed until someone wants to change it.
  const [more, setMore] = useState(goal !== undefined)
  const latestPick = useRef(0)
  const [asking, setAsking] = useState(false)
  // Set once the goal exists, so a retry after a failed photo never makes a second goal.
  const savedId = useRef(goal?.id)
  const key = useRef(crypto.randomUUID()) // the same for every try to save this goal
  const form = useRef<HTMLFormElement>(null)

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  function set<K extends keyof GoalInput>(key: K, value: GoalInput[K]) {
    setInput((old) => ({ ...old, [key]: value }))
  }

  // A new goal gets a sentence and steps that fit its name; anything typed by hand stays.
  function name(title: string) {
    const idea = ideaFor({ title })
    const fill = (key: Filled, text: string) => (goal || own[key] ? {} : { [key]: title.trim() ? text : '' })
    setInput((old) => ({ ...old, title, topic: goal || planned ? old.topic : '', ...fill('line', idea.line), ...fill('stepLow', idea.low), ...fill('stepMedium', idea.medium), ...fill('stepFull', idea.full) }))
    if (!goal && !ownOutline) setOutline(title.trim() && known({ title }) ? idea.pieces : '')
  }
  // AI only fills in the form. Nothing is saved until the person saves the goal.
  async function plan() {
    if (planning || busy) return
    if (!input.title.trim()) return explain(t('Name your goal.'), 'title')
    setPlanning(true)
    setError('')
    try {
      const p = await api.plan({ title: input.title, deadline: input.deadline ?? '', perWeek: input.perWeek })
      setInput((old) => ({ ...old, topic: p.topic, stepLow: p.stepLow, stepMedium: p.stepMedium, stepFull: p.stepFull, ...(goal ? {} : { line: p.line, unit: p.unit }) }))
      setOwn({ line: true, stepLow: true, stepMedium: true, stepFull: true })
      setOutline(writeOutline(keepFinished(goal?.pieces ?? [], p.pieces)))
      setOwnOutline(true)
      if (!goal) {
        setCounted(p.hasNumber)
        setNumbers(p.hasNumber ? { start: written(p.start), target: written(p.target) } : { start: '', target: '' })
      }
      setPlanned(true)
      setMore(true)
    } catch (e) {
      explain(messageOf(e), e instanceof ApiError ? e.field : undefined)
    } finally {
      setPlanning(false)
    }
  }
  function count(on: boolean) {
    setCounted(on)
    if (on && !input.unit) set('unit', ideaFor(input).unit ?? '')
  }

  function explain(message: string, field?: string) {
    setError(message)
    const input = form.current?.querySelector<HTMLElement>(`[name="${field}"]`)
    input?.closest('details')?.setAttribute('open', '') // nobody can focus a hidden field
    input?.focus()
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

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || preparing || planning) return
    const missing = REQUIRED.find(([key]) => !String(input[key]).trim())
    if (missing) return explain(t(missing[1]), missing[0])
    const [start, target] = [readNumber(numbers.start || '0'), readNumber(numbers.target)]
    if (counted && target === undefined) return explain(t('Fill in the number you want to reach.'), 'target')
    if (counted && start === undefined) return explain(goal ? t('Fill in where you started.') : t('Fill in where you are now.'), 'start')
    const complete = { ...input, stepFull: input.stepFull.trim() || input.stepMedium, deadline: input.deadline || null, ...(counted ? { start: start!, target: target! } : { start: null, target: null, unit: '' }) }
    await run(async () => {
      if (savedId.current) await api.updateGoal(savedId.current, complete)
      else savedId.current = (await api.createGoal({ ...complete, key: key.current })).id
      if (outline.trim() !== before) await api.setPieces(savedId.current, readOutline(outline))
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

  const shown = preview ?? (goal?.photoVersion ? photoUrl(goal) : undefined)
  const text = (key: 'why' | 'unit' | Filled, max: number, placeholder: string) => ({
    name: key, value: input[key], maxLength: max, placeholder,
    onChange: (e: ChangeEvent<HTMLInputElement>) => { set(key, e.target.value); setOwn((old) => ({ ...old, [key]: true })) },
  })

  return (
    <>
    <Banner of="goals" names={input.title.trim() ? [...new Set([...ideaFor(input).photos, 'satin', 'dusk'])].slice(0, 6) : undefined}><h1>{heading}</h1></Banner>
    <form className="narrow stack goal-form" ref={form} onSubmit={submit} noValidate>
      <fieldset className="stack all" disabled={planning}>{/* so an answer never replaces what was typed meanwhile */}
      <label className="field">{goal ? t('Goal') : t('What do you want?')}<input name="title" value={input.title} maxLength={80} placeholder={t('Save money, run 10K, read more')} onChange={(e) => name(e.target.value)} /></label>
      {!goal && !input.title.trim() && (
        <div className="row ideas" role="group" aria-label={t('Ideas')}>
          {TEMPLATES.map((topic) => { const { title } = ideaFor({ title: '', topic }); return <button key={topic} type="button" className="word" onClick={() => name(title)}>{title}</button> })}
        </div>
      )}
      {!goal && input.title.trim() && <p className="soft">{t('Your first to-do: {step}', { step: readOutline(outline)[0]?.pieces[0] ?? readOutline(outline)[0]?.title ?? input.stepMedium })}</p>}
      <label className="field">{goal ? t('By when') : t('By when?')}<input type="date" name="deadline" value={input.deadline ?? ''} onChange={(e) => set('deadline', e.target.value || null)} /></label>

      <fieldset>
        <legend>{goal ? t('Times a week') : t('How many times a week?')}</legend>
        <div className="seven">
          {[1, 2, 3, 4, 5, 6, 7].map((n) => <button key={n} type="button" className="word" aria-label={t('{n} times a week', { n })} aria-pressed={input.perWeek === n} onClick={() => set('perWeek', n)}>{n}</button>)}
        </div>
        <p className="soft">{t("Dimmer picks the days, so your goals don't pile up on one.")}</p>
      </fieldset>

      {ai && (
        <section className="stack">
          <button type="button" className="secondary" disabled={planning || busy} onClick={() => void plan()}>{planning ? t('Making your plan…') : planned ? t('Make another plan') : t('Plan it with AI')}</button>
          <p className="soft" role="status">{planning ? t('This can take half a minute.') : planned ? goal ? t("Here is a plan. Pieces you finished are kept. Change what doesn't fit, then save.") : t("Here is a plan. Change what doesn't fit, then save.") : t("It breaks your goal into small steps, and you check them first. The goal's name, date and times a week are sent to Claude, made by Anthropic.")}</p>
        </section>
      )}

      <details className="more-fields" open={more} onToggle={(e) => setMore(e.currentTarget.open)}>
      <summary>{goal ? t('The details') : t('Change the details')}{!goal && <span className="soft">{t('A target number, the breakdown, steps and photo. You can do this later.')}</span>}</summary>
      <fieldset className="stack">
        <legend>{t('How will you see that you are closer?')}</legend>
        <div className="row">
          <button type="button" className="word" aria-pressed={counted} onClick={() => count(true)}>{t('With a number')}</button>
          <button type="button" className="word" aria-pressed={!counted} onClick={() => count(false)}>{t('Without a number')}</button>
        </div>
        {counted && (
          <div className="three">
            <label className="field">{goal ? t('Started at') : t('Now')}<input inputMode="decimal" name="start" placeholder="0" value={numbers.start} onChange={(e) => setNumbers({ ...numbers, start: e.target.value })} /></label>
            <label className="field">{t('Goal number')}<input inputMode="decimal" name="target" value={numbers.target} onChange={(e) => setNumbers({ ...numbers, target: e.target.value })} /></label>
            <label className="field">{t('Unit')}<input {...text('unit', 12, t('IDR, km'))} /></label>
          </div>
        )}
        <p className="soft">{counted ? `${readNumber(numbers.target) ? `${t('From {from} to {to}.', { from: amount(readNumber(numbers.start) ?? 0, ''), to: amount(readNumber(numbers.target)!, input.unit) })} ` : ''}${t('Dimmer splits it into quarters, months and weeks.')}` : t('Dimmer counts the pieces below, or asks how it feels once a week.')}</p>
      </fieldset>

      <label className="field">{t('Break it into pieces')}
        <span className="soft">{t('One per line. Start smaller ones with a dash. The next open piece becomes your step of the day.')}</span>
        <textarea name="pieces" rows={Math.min(14, Math.max(4, outline.split('\n').length + 1))} value={outline} onChange={(e) => { setOutline(e.target.value); setOwnOutline(true) }} />
      </label>
      {!outline.trim() && <button type="button" className="secondary" onClick={() => setOutline(ideaFor(input).pieces)}>{t('Suggest pieces')}</button>}

      <fieldset className="stack">
        <legend>{t('Your step')}</legend>
        <label className="field">{t('On a normal day')}<input {...text('stepMedium', 120, t('Run 3 km'))} /></label>
        <label className="field">{t('On a low energy day')}<input {...text('stepLow', 120, t('Walk for 10 minutes'))} /></label>
        <label className="field">{t('On a high energy day')}<input {...text('stepFull', 120, t('Run 5 km'))} /></label>
      </fieldset>

      <label className="field">{t('Sentence on your board')}<input {...text('line', 60, t('I finish what I start.'))} /></label>
      <label className="field">{t('Why it matters, if you like')}<input {...text('why', 200, t('To feel strong again'))} /></label>
      <label className="photo-pick">
        {shown && <img src={shown} alt="" />}
        <span>{preparing ? t('Preparing photo…') : shown ? t('Change photo') : t('Add your own photo, if you like')}</span>
        <input type="file" accept="image/*" aria-label={t('Photo')} onChange={choosePhoto} />
      </label>
      </details>
      </fieldset>

      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy || preparing || planning}>{t('Save goal')}</button>
      {onCancel && <button type="button" className="secondary" onClick={onCancel}>{t('Cancel')}</button>}
      {goal && !asking && <button type="button" className="plain" onClick={() => setAsking(true)}>{t('Delete goal')}</button>}
      {goal && asking && (
        <button type="button" className="plain" disabled={busy} onClick={() => run(async () => { await api.deleteGoal(goal.id); await onSaved() })}>
          {t('Delete {goal} and its {steps}', { goal: goal.title, steps: stepCount(goal.steps) })}
        </button>
      )}
    </form>
    </>
  )
}
