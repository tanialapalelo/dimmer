import { useMemo, useRef, useState } from 'react'
import { api, messageOf, type Goal } from '../lib/api'
import { GROUPS, has, mix, search, tileOf, titleOf, type Choice, type Group } from '../lib/catalog'
import { draftOf, inputFrom, lighten, missing, type Answers, type Draft } from '../lib/fit'
import { ideaFor } from '../lib/ideas'
import { ready } from '../lib/photos'
import { boardYear } from '../lib/progress'
import { usualDays } from '../lib/spread'
import { inputOf } from '../lib/steps'
import { tinted } from '../lib/tinted'
import { t } from '../lib/words'
import { Banner } from './Banner'
import { Check } from './Icons'
import { Photo } from './Photo'
import { PlanView } from './Plan'
import { Questions } from './Questions'

/** Choosing goals has three parts: tap them, a question or two about each, and the plan. */
export type Making = 'plan' | number // the goal that is asked about

interface Props {
  goals: Goal[] // that are there already
  breakUntil: string
  at?: Making
  onAt: (at: Making) => void
  onBack: () => void
  onStart: () => void // saving starts
  onFailed: (some: boolean) => void // it stopped halfway: whether some goals were saved
  onOwn: (title: string) => void
  onSaved: () => Promise<void>
}

export function Templates({ goals, breakUntil, at, onAt, onBack, onStart, onFailed, onOwn, onSaved }: Props) {
  const [picked, setPicked] = useState<Choice[]>([])
  const [answers, setAnswers] = useState<Record<string, Answers>>({})
  const [plan, setPlan] = useState<{ from: string; drafts: Draft[] }>({ from: '', drafts: [] })
  const [error, setError] = useState<{ text: string; id?: string }>()
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState<string[]>([]) // saved already, when a later one failed
  const made = useRef(new Map<string, string>()) // the server's ID of a goal whose steps may still be missing

  const toggle = (choice: Choice) => setPicked((old) => (old.includes(choice) ? old.filter((p) => p !== choice) : [...old, choice]))
  const open = picked.filter((c) => !created.includes(c.id))

  function makePlan(given = answers) {
    const from = JSON.stringify([open.map((c) => c.id), given])
    // Going back to look doesn't undo what someone changed in the plan.
    if (from !== plan.from) {
      const taken = goals.filter((g) => !g.reached).map((g) => g.usual)
      const drafts: Draft[] = []
      for (const choice of open) {
        const draft = draftOf(choice, given[choice.id] ?? {}, taken)
        drafts.push(draft)
        if (choice.kind !== 'project') taken.push(draft.days.length ? draft.days : usualDays(draft.perWeek, taken))
      }
      setPlan({ from, drafts: lighten(drafts, goals) })
    }
    setError(undefined)
    onAt('plan')
  }

  async function start() {
    if (busy) return
    const wrong = plan.drafts.find((d) => missing(d))
    if (wrong) {
      const [text, line] = missing(wrong)!
      setError({ text: `${wrong.title || titleOf(wrong.choice)}: ${t(text)}` })
      document.querySelector<HTMLElement>(`#plan-${wrong.id} [name="${line === 'steps' ? 'pieces' : line}"]`)?.focus()
      return
    }
    onStart()
    setBusy(true)
    setError(undefined)
    try {
      for (const draft of plan.drafts) {
        if (created.includes(draft.id)) continue
        const known = made.current.get(draft.id)
        const input = inputFrom(draft)
        if (known) await api.updateGoal(known, input)
        const id = known ?? (await api.createGoal(input)).id
        made.current.set(draft.id, id)
        if (draft.choice.kind === 'project') await api.setPieces(id, inputOf(draft.steps))
        setCreated((old) => [...old, draft.id])
      }
      await onSaved()
    } catch (e) {
      setError({ text: messageOf(e) })
      setBusy(false)
      onFailed(made.current.size > 0)
    }
  }

  if (at === 'plan' && plan.drafts.length > 0) {
    return <PlanView drafts={plan.drafts} goals={goals} breakUntil={breakUntil} saved={created} busy={busy} error={error?.text} onStart={() => void start()} onBack={onBack}
      onChange={(id, change) => setPlan((old) => ({ ...old, drafts: old.drafts.map((d) => (d.id === id ? change(d) : d)) }))}
      onRemove={(id) => {
        const left = plan.drafts.filter((d) => d.id !== id)
        setPicked((old) => old.filter((c) => c.id !== id))
        setPlan({ from: JSON.stringify([left.map((d) => d.id), answers]), drafts: left })
        if (left.length === 0) onBack()
      }} />
  }
  const asked = typeof at === 'number' ? open[at] : undefined
  if (asked && typeof at === 'number') {
    return <Questions key={asked.id} choice={asked} at={at} of={open.length} answers={answers[asked.id] ?? {}} onBack={onBack} onSkip={() => makePlan()}
      onNext={(given) => {
        const all = { ...answers, [asked.id]: given }
        setAnswers(all)
        if (at + 1 < open.length) onAt(at + 1)
        else makePlan(all)
      }} />
  }
  return <Choose goals={goals} picked={picked} created={created} onToggle={toggle} onNext={() => { if (open.length) onAt(0); else void onSaved() }} onOwn={onOwn} />
}

/** About seventy goals, in groups or found by a word. */
function Choose({ goals, picked, created, onToggle, onNext, onOwn }: { goals: Goal[]; picked: Choice[]; created: string[]; onToggle: (choice: Choice) => void; onNext: () => void; onOwn: (title: string) => void }) {
  const [group, setGroup] = useState<Group>()
  const [text, setText] = useState('')
  const looked = text.trim()
  // What was chosen elsewhere stays in sight on the first screen.
  const shown = useMemo(() => (looked ? search(looked) : group ? search('').filter((c) => c.group === group) : mix()), [looked, group])
  return (
    <>
      <Banner of="goals"><h1>{t('What do you want in {year}?', { year: boardYear() })}</h1></Banner>
      <div className="templates stack">
        <p>{t('Tap everything you want this year. Three is a good number to start with. Then come one or two quick questions, and your plan.')}</p>
        <div className="find">
          <input className="text" type="search" aria-label={t('Search goals')} placeholder={t('Search: save, run, read…')} value={text} onChange={(e) => setText(e.target.value)} />
          <button className="secondary" onClick={() => onOwn(shown.length ? '' : looked)}>{t('Write my own goal')}</button>
        </div>
        <div className="groups" role="group" aria-label={t('Kinds of goals')}>
          <button className="word" aria-pressed={!group && !looked} onClick={() => { setGroup(undefined); setText('') }}>{t('A bit of everything')}</button>
          {GROUPS.map(([g, label]) => <button key={g} className="word" aria-pressed={group === g && !looked} onClick={() => { setGroup(g); setText('') }}>{t(label)}</button>)}
        </div>
        <ul className="tiles" aria-label={t('Ideas')}>
          {shown.map((choice) => {
            const mine = !picked.includes(choice) && has(choice, goals)
            return <li key={choice.id} style={tinted(ideaFor({ title: '', topic: choice.topic }).color)}>
              <button aria-pressed={picked.includes(choice)} disabled={mine || created.includes(choice.id)} onClick={() => onToggle(choice)}>
                <Photo src={ready(choice.photo)} width="(min-width: 800px) 280px, 45vw" />
                <b>{tileOf(choice)}</b>
                {mine ? <small>{t('On your board')}</small> : <i><Check /></i>}
              </button>
            </li>
          })}
        </ul>
        {shown.length === 0 && <p role="status">{t('Nothing with “{text}” yet. Write it yourself, and Dimmer helps with the steps.', { text: looked })}</p>}
      </div>
      {picked.length > 0 && (
        <div className="start">
          <p className="chosen">{picked.map((c) => <button key={c.id} className="word" aria-label={t('Remove {name}', { name: tileOf(c) })} disabled={created.includes(c.id)} onClick={() => onToggle(c)}>{tileOf(c)} <span aria-hidden="true">×</span></button>)}</p>
          <button className="primary" onClick={onNext}>{picked.length === 1 ? t('Go on with 1 goal') : t('Go on with {n} goals', { n: picked.length })}</button>
        </div>
      )}
    </>
  )
}
