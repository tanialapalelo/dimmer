import { useState } from 'react'
import { api, messageOf, type Goal } from '../lib/api'
import { dateOf } from '../lib/month'
import { daysAfter } from '../lib/spread'
import { locale, t } from '../lib/words'
import { MonthPick } from './MonthPick'

interface Props {
  goal: Goal
  now: Date
  late?: boolean // its day has passed, so today is a new day for it too
  disabled: boolean
  onMoved: (to: string) => Promise<void> // to is the day in words
}

/** Puts a step on another day: tomorrow, this weekend, or a date to pick. */
export function Move({ goal, now, late, disabled, onMoved }: Props) {
  const [open, setOpen] = useState(false)
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const tomorrow = daysAfter(now, 1)
  // On Friday tomorrow is the weekend, and in it there is nothing to wait for.
  const saturday = now.getDay() >= 1 && now.getDay() <= 4 ? daysAfter(now, 6 - now.getDay()) : undefined

  async function move(to: string) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await api.move(goal.id, to)
      const day = new Date(`${to}T00:00:00`)
      await onMoved(to === dateOf(now) ? t('moved to today') : t('moved to {date}', { date: day.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }) }))
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }
  const choices = (
    <>
      <button className="act" disabled={disabled || busy} onClick={() => void move(tomorrow)}>{t('Tomorrow')}</button>
      {saturday && <button className="act" disabled={disabled || busy} onClick={() => void move(saturday)}>{t('This weekend')}</button>}
      <button className="act" aria-expanded={picking} disabled={disabled || busy} onClick={() => setPicking(!picking)}>{t('Pick a date')}</button>
      {picking && <MonthPick label={t('Pick a date')} value="" min={tomorrow} disabled={disabled || busy} onPick={(date) => void move(date)} />}
    </>
  )
  return (
    <>
      {late ? <button className="act main" disabled={disabled || busy} aria-label={`${t('Move it to today?')} ${goal.title}`} onClick={() => void move(dateOf(now))}>{t('Move it to today?')}</button>
        : <button className="act" aria-expanded={open} aria-label={`${t('Move')}: ${goal.title}`} disabled={disabled} onClick={() => setOpen(!open)}>{t('Move')}</button>}
      {(open || late) && <div className="choices" role="group" aria-label={t('Move {goal} to', { goal: goal.title })}>{choices}</div>}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
