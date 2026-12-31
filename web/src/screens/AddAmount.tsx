import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { api, messageOf, type Goal, type Level } from '../lib/api'
import { howMany } from '../lib/counts'
import { amount, readNumber, suggested, wayOf } from '../lib/progress'
import { tinted } from '../lib/tinted'
import { t } from '../lib/words'
import { Photo } from './Photo'

interface Props {
  goal: Goal
  level: Level
  day?: string // yesterday, or empty for today
  disabled: boolean
  picture?: string
  color?: string
  onAdded: (value: number) => void // after it was saved
  children?: ReactNode
}

/** One line of the list for a goal with a number: type what you added, or tap the suggestion. */
export function AddAmount({ goal, level, day, disabled, picture, color, onAdded, children }: Props) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const key = useRef(crypto.randomUUID()) // the same for every try, so an amount never counts twice
  const field = useRef<HTMLInputElement>(null)
  const idea = suggested(goal, level)

  async function add(value: number | undefined) {
    if (busy || disabled) return
    if (value === undefined || value <= 0) {
      setError(t('Fill in a number above 0.'))
      field.current?.focus()
      return
    }
    setBusy(true)
    setError('')
    try {
      await api.addAmount(goal.id, key.current, value, day)
      key.current = crypto.randomUUID()
      setText('')
      onAdded(value)
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }
  const label = goal.unit ? t('Amount in {unit}: {goal}', { unit: goal.unit, goal: goal.title }) : t('Amount: {goal}', { goal: goal.title })
  return (
    <li className="adding" style={tinted(color)}>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); void add(readNumber(text)) }} noValidate>
        <p><b>{goal.title}</b><small>{wayOf(goal)}</small></p>
        <div className="amount">
          <input ref={field} className="text" inputMode="decimal" enterKeyHint="done" autoComplete="off" maxLength={20} placeholder={howMany(goal.unit)} aria-label={label} value={text} disabled={disabled} onChange={(e) => setText(e.target.value)} />
          <button className="primary" disabled={busy || disabled}>{t('Add')}</button>
        </div>
      </form>
      {picture && <Photo src={picture} width="(min-width: 1000px) 320px, 45vw" />}
      <div className="acts">
        {idea !== undefined && <button className="act" disabled={busy || disabled} aria-label={`${t('Add {amount}', { amount: amount(idea, goal.unit) })}: ${goal.title}`} onClick={() => void add(idea)}>{t('Add {amount}', { amount: amount(idea, goal.unit) })}</button>}
        {children}
      </div>
      {error && <p role="alert">{error}</p>}
    </li>
  )
}
