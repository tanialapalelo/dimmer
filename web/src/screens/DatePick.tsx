import { useId, useRef, useState } from 'react'
import { dateOf } from '../lib/month'
import { longDate, shortDate } from '../lib/progress'
import { t } from '../lib/words'
import { Days } from './Icons'
import { MonthPick } from './MonthPick'

interface DateProps {
  label: string
  value: string // "2027-03-14", or empty
  min?: string // today, when it is not given
  max?: string
  disabled?: boolean
  onPick: (date: string) => void
}

/** A date that opens a month to choose from, right under it. */
export function DateInput({ label, value, min = dateOf(new Date()), max, disabled, onPick }: DateProps) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const id = useId()
  const close = () => { setOpen(false); button.current?.focus() }
  return (
    <>
      <button ref={button} type="button" className="word pick" aria-label={value ? `${label}: ${longDate(value)}` : label} aria-expanded={open} aria-controls={open ? id : undefined} disabled={disabled} onClick={() => setOpen(!open)}>
        <Days />{value ? longDate(value) : t('Pick a date')}
      </button>
      {open && <div className="picked-in" id={id} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close() } }}>
        <MonthPick label={label} value={value} min={min} max={max} disabled={disabled} onPick={(date) => { close(); onPick(date) }} />
      </div>}
    </>
  )
}

interface Props {
  name: string // of the step
  date: string | null
  own: boolean // the person chose it, also when that is no date
  disabled?: boolean
  onPick: (date: string | null, own: boolean) => void
}

/** The date of a step, and who chose it. One tap opens the month. */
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
          <MonthPick label={t('Date of {step}', { step: name })} value={date ?? ''} min={dateOf(new Date())} onPick={(d) => choose(d, true)} />
          {(date || !own) && <button type="button" className="word" onClick={() => choose(null, true)}>{t('No date')}</button>}
          {own && <button type="button" className="word" onClick={() => choose(null, false)}>{t('Let Dimmer choose')}</button>}
        </div>
      )}
    </>
  )
}
