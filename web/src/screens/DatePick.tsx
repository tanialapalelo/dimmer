import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { dateOf } from '../lib/month'
import { shortDate } from '../lib/progress'
import { t } from '../lib/words'

interface DateProps {
  label: string
  value: string // "2027-03-14", or empty
  min?: string
  disabled?: boolean
  open?: boolean // the calendar opens with it
  onPick: (date: string) => void
}

/** A date to pick or to type. A typed one only counts once it is complete. */
export function DateInput({ label, value, min, disabled, open, onPick }: DateProps) {
  const [text, setText] = useState(value)
  const [given, setGiven] = useState(value)
  if (given !== value) { // it was changed somewhere else
    setGiven(value)
    setText(value)
  }
  const typing = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (open) showCalendar(input.current) }, [open])

  function pick(date: string) {
    typing.current = false
    if (!date || date === value) setText(value)
    else if (min && date < min) setText(value)
    else onPick(date)
  }
  function press(e: KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault() // not the form around it
      pick(text)
    } else if (e.key.length === 1 || e.key.startsWith('Arrow') || e.key === 'Backspace') typing.current = true
  }
  return (
    <input ref={input} type="date" className="text" aria-label={label} value={text} min={min} max="2100-12-31" disabled={disabled} onKeyDown={press} onBlur={() => typing.current && pick(text)}
      onClick={(e) => showCalendar(e.currentTarget)} onChange={(e) => { setText(e.target.value); if (!typing.current) pick(e.target.value) }} />
  )
}

function showCalendar(input: HTMLInputElement | null) {
  try {
    input?.showPicker()
  } catch {
    input?.focus() // an older browser: the field itself still works
  }
}

interface Props {
  name: string // of the step
  date: string | null
  own: boolean // the person chose it, also when that is no date
  disabled?: boolean
  onPick: (date: string | null, own: boolean) => void
}

/** The date of a step, and who chose it. One tap opens the calendar. */
export function DatePick({ name, date, own, disabled, onPick }: Props) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const id = useId()
  const shown = date ? shortDate(date) : own ? t('No date') : t('Pick a date')
  function choose(next: string | null, mine: boolean) {
    setOpen(false)
    button.current?.focus()
    onPick(next, mine)
  }
  return (
    <>
      <button ref={button} type="button" className="date" data-own={own} aria-expanded={open} aria-controls={open ? id : undefined} disabled={disabled}
        aria-label={`${name}: ${shown}${date ? `, ${own ? t('chosen by you') : t('chosen by Dimmer')}` : ''}. ${t('Change the date')}`} onClick={() => setOpen(!open)}>
        <b>{shown}</b>
        {(date || own) && <small>{own ? t('you chose') : t('by Dimmer')}</small>}
      </button>
      {open && (
        <div className="date-choices" id={id} role="group" aria-label={t('Date of {step}', { step: name })} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); button.current?.focus() } }}>
          <DateInput label={t('Date of {step}', { step: name })} value={date ?? ''} min={dateOf(new Date())} open onPick={(d) => choose(d, true)} />
          {(date || !own) && <button type="button" className="word" onClick={() => choose(null, true)}>{t('No date')}</button>}
          {own && <button type="button" className="word" onClick={() => choose(null, false)}>{t('Let Dimmer choose')}</button>}
        </div>
      )}
    </>
  )
}
