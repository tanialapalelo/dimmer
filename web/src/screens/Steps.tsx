import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent } from 'react'
import { readSteps, stepsOf, type Step } from '../lib/steps'
import { t } from '../lib/words'
import { DatePick } from './DatePick'
import { Close } from './Icons'

interface Props {
  steps: Step[] // with the dates they get
  dated: boolean
  onAnother?: (title: string) => string // another way to do a step
  onChange: (change: (steps: Step[]) => Step[]) => void
}

/** The steps of a goal, one under the other, each with its date. */
export function Steps({ steps, dated, onAnother, onChange }: Props) {
  const list = useRef<HTMLOListElement>(null)
  const focus = useRef<string>(undefined) // the step to type in after the next change

  useEffect(() => {
    if (focus.current === undefined) return
    list.current?.querySelector<HTMLElement>(`[data-key="${focus.current}"] textarea`)?.focus()
    focus.current = undefined
  })

  const change = (step: Step, more: Partial<Step>) => onChange((old) => old.map((s) => (s.key === step.key ? { ...s, ...more } : s)))
  function add(after: Step | undefined, titles: string[] = ['']) {
    const added = stepsOf(titles)
    focus.current = added.at(-1)!.key
    onChange((old) => old.toSpliced(after ? old.findIndex((s) => s.key === after.key) + 1 : old.length, 0, ...added))
  }
  function remove(step: Step, to?: Step) {
    focus.current = to?.key
    onChange((old) => old.filter((s) => s.key !== step.key))
  }

  function press(e: KeyboardEvent, i: number) {
    if (e.nativeEvent.isComposing) return
    const step = steps[i]!
    if (e.key === 'Enter') {
      e.preventDefault() // a new step, not a saved goal
      add(step)
    }
    if (e.key === 'Backspace' && !step.title && steps.length > 1) {
      e.preventDefault()
      remove(step, steps[Math.max(0, i - 1)])
    }
  }
  function paste(e: ClipboardEvent, step: Step) {
    const pasted = readSteps(e.clipboardData.getData('text'))
    if (pasted.length < 2) return
    e.preventDefault()
    if (step.title) return add(step, pasted)
    change(step, { title: pasted[0]! }) // an empty step makes room for the first one
    add(step, pasted.slice(1))
  }

  const numbered = steps.filter((s) => !s.heading)
  return (
    <div className="steps-edit" role="group" aria-label={t('Steps')}>
      <ol ref={list}>
        {steps.map((step, i) => {
          const n = numbered.indexOf(step) + 1
          const name = step.title || (step.heading ? t('Heading') : t('Step {n}', { n }))
          return (
            <li key={step.key} data-key={step.key} data-heading={step.heading} data-done={step.done}>
              {!step.heading && <span className="number" aria-hidden="true">{n}</span>}
              <textarea rows={1} name={step === numbered[0] ? 'pieces' : undefined} value={step.title} maxLength={120} enterKeyHint="next" placeholder={step.heading ? t('Heading') : t('What do you do then?')}
                aria-label={step.heading ? t('Heading') : t('Step {n}', { n })}
                onChange={(e) => change(step, { title: e.target.value.replace(/\n/g, ' ') })} onKeyDown={(e) => press(e, i)} onPaste={(e) => paste(e, step)} />
              <button type="button" className="away" aria-label={t('Remove {name}', { name })} onClick={() => remove(step, steps[i - 1] ?? steps[i + 1])}><Close /></button>
              {onAnother && step.title && !step.heading && <button type="button" className="word another" aria-label={`${t('Try another')}: ${name}`} onClick={() => change(step, { title: onAnother(step.title) })}>{t('Try another')}</button>}
              {dated && !step.heading && (step.done ? <span className="soft">{t('done')}</span> : <DatePick name={name} date={step.due} own={step.own} onPick={(due, own) => change(step, { due, own })} />)}
            </li>
          )
        })}
      </ol>
      <button type="button" className="word" onClick={() => add(undefined)}>{t('Add a step')}</button>
    </div>
  )
}
