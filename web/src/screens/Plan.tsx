import type { ReactNode } from 'react'
import { stepCount, type Goal, type Kind } from '../lib/api'
import { howMany } from '../lib/counts'
import { isCurrency, setCurrency } from '../lib/currency'
import { another, anotherStep, inOther, missing, monthsUntil, named, type Draft, type Line } from '../lib/fit'
import { ideaFor } from '../lib/ideas'
import { ready } from '../lib/photos'
import { amount, readNumber } from '../lib/progress'
import { usualDays } from '../lib/spread'
import { withDates, type Others } from '../lib/steps'
import { tinted } from '../lib/tinted'
import { t, type Text } from '../lib/words'
import { Money } from './Currency'
import { Days } from './Days'
import { Deadline } from './Deadline'
import { Photo } from './Photo'
import { Steps } from './Steps'

const KINDS: Record<Kind, Text> = { habit: 'Every week', project: 'Step by step', number: 'A number to reach' }

interface Props {
  drafts: Draft[]
  goals: Goal[]
  breakUntil: string
  saved: string[]
  busy: boolean
  error?: string
  onChange: (id: string, change: (draft: Draft) => Draft) => void
  onRemove: (id: string) => void
  onStart: () => void
  onBack: () => void
}

/** The whole plan in one view. Every line can be typed over, or swapped for another suggestion. */
export function PlanView({ drafts, goals, breakUntil, saved, busy, error, onChange, onRemove, onStart, onBack }: Props) {
  // Each goal gets its days and dates next to the ones before it, the way the server does it.
  const taken = goals.filter((g) => !g.reached).map((g) => g.usual)
  const others: Others = [...goals]
  const rows = drafts.map((draft) => {
    const days = draft.days.length ? draft.days : usualDays(draft.perWeek, taken)
    if (draft.choice.kind !== 'project') taken.push(days)
    const steps = withDates(draft.steps, { deadline: draft.deadline, others, breakUntil })
    if (draft.choice.kind === 'project') others.push({ kind: 'project', reached: null, perWeek: 1, pieces: steps.map((s) => ({ ...s, id: s.key, doneOn: null })) })
    return { draft, days, steps }
  })
  return (
    <div className="your-plan stack">
      <h1>{t('This is your plan')}</h1>
      <p>{t('Change any line by typing in it, or tap “Try another”. You can still change everything later.')}</p>
      {rows.map(({ draft: d, days, steps }) => {
        const { kind } = d.choice
        const change = (next: (draft: Draft) => Draft) => onChange(d.id, next)
        const line = (of: Line, label: string, max: number) => (
          <Row label={label} onAnother={() => change((old) => another(old, of))}>
            <input className="text" name={of} aria-label={label} maxLength={max} value={d[of]} aria-invalid={error !== undefined && missing(d)?.[1] === of} inputMode={of === 'target' ? 'decimal' : undefined}
              onChange={(e) => change((old) => (of === 'title' ? { ...old, title: e.target.value, ownTitle: true } : named({ ...old, [of]: e.target.value, ...(of === 'target' && { ownTarget: true }) })))} />
          </Row>
        )
        const does = <>{line('medium', t('What I do'), 120)}{line('low', t('On a low energy day'), 120)}{line('full', t('On a high energy day'), 120)}</>
        const target = readNumber(d.target)
        return (
          <section key={d.id} id={`plan-${d.id}`} className="planned" aria-label={d.title} style={tinted(ideaFor({ title: '', topic: d.choice.topic }).color)}>
            <fieldset className="all" disabled={busy || saved.includes(d.id)}>
              <figure><Photo src={ready(d.choice.photo)} width="(min-width: 800px) 420px, 100vw" /><figcaption>{t(KINDS[kind])}</figcaption></figure>
              <div className="lines">
                {line('title', t('Goal'), 80)}
                {kind === 'habit' && does}
                {kind === 'number' && (
                  <>
                    {line('target', howMany(d.choice.kind === 'number' && !isCurrency(d.choice.en.unit) ? d.unit : ''), 20)}
                    {isCurrency(d.choice.en.unit)
                      ? <Money value={d.unit} onPick={(next) => { setCurrency(next); change((old) => inOther(old, next)) }} onOther={(unit) => change((old) => ({ ...old, unit }))} />
                      : d.choice.en.medium && does}
                    {target !== undefined && <p className="soft">{d.deadline && isCurrency(d.choice.en.unit) ? t('That is about {amount} a month. You start at 0.', { amount: amount(Math.ceil(target / monthsUntil(d.deadline)), d.unit) }) : d.choice.en.medium ? t('You start at 0. On Today you tick what you did, and add one when you finish it.') : t('You start at 0, and fill in on Today what you added.')}</p>}
                  </>
                )}
                {line('line', t('Sentence on your board'), 60)}
                {kind === 'habit' && <Days legend={t('On which days?')} days={days} own={d.days.length > 0} onChange={(next) => change((old) => named({ ...old, days: next, perWeek: next.length || old.perWeek }))} />}
                {kind !== 'habit' && <Deadline value={d.deadline} onChange={(deadline) => change((old) => ({ ...old, deadline }))} />}
                {kind === 'project' && (
                  <div className="stack">
                    <h2>{stepCount(steps.length)}</h2>
                    <Steps steps={steps} dated onAnother={anotherStep} onChange={(next) => change((old) => ({ ...old, steps: next(old.steps) }))} />
                  </div>
                )}
                <button type="button" className="plain danger out" aria-label={t('Remove {name}', { name: d.title })} onClick={() => onRemove(d.id)}>{t('Leave this goal out')}</button>
              </div>
            </fieldset>
          </section>
        )
      })}
      <div className="start">
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy} onClick={onStart}>{busy ? t('Making your board…') : t('Start with this plan')}</button>
        <button className="secondary" disabled={busy} onClick={onBack}>{t('Back')}</button>
      </div>
    </div>
  )
}

function Row({ label, onAnother, children }: { label: string; onAnother: () => void; children: ReactNode }) {
  return <div className="swap"><span aria-hidden="true">{label}</span>{children}<button type="button" className="word" aria-label={`${t('Try another')}: ${label}`} onClick={onAnother}>{t('Try another')}</button></div>
}
