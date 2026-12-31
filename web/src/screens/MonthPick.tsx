import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { dateOf, daysOf, monthName } from '../lib/month'
import { longDate } from '../lib/progress'
import { t } from '../lib/words'
import { Back, Forward } from './Icons'

interface Props {
  label: string
  value: string // "2027-03-14", or empty
  min: string
  max?: string
  disabled?: boolean
  onPick: (date: string) => void
}

const dayOf = (date: string) => new Date(`${date}T00:00:00`)
/** Some months on, and never past the end of a short one. */
function monthsOn(date: string, months: number): string {
  const d = dayOf(date)
  const last = new Date(d.getFullYear(), d.getMonth() + months + 1, 0).getDate()
  return dateOf(new Date(d.getFullYear(), d.getMonth() + months, Math.min(d.getDate(), last)))
}
function daysOn(date: string, days: number): string {
  const d = dayOf(date)
  return dateOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days))
}

/** A month to tap a day in. It opens right where it is asked for, and the arrow keys walk through it. */
export function MonthPick({ label, value, min, max = '9999-12-31', disabled, onPick }: Props) {
  const inside = (date: string) => (date < min ? min : date > max ? max : date)
  const [at, setAt] = useState(() => inside(value || min)) // the day the keyboard is on; its month is shown
  const box = useRef<HTMLDivElement>(null)
  const walk = useRef(true) // the keyboard follows: at the start, and after an arrow key
  const month = at.slice(0, 7)
  const today = dateOf(new Date())
  const { days, empty } = daysOf(month)

  useEffect(() => { box.current?.scrollIntoView?.({ block: 'nearest' }) }, [])
  useEffect(() => {
    if (!walk.current) return
    walk.current = false
    box.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true })
  }, [at])

  function press(e: KeyboardEvent) {
    const weekday = (dayOf(at).getDay() + 6) % 7
    const keys: Record<string, () => string> = {
      ArrowLeft: () => daysOn(at, -1), ArrowRight: () => daysOn(at, 1), ArrowUp: () => daysOn(at, -7), ArrowDown: () => daysOn(at, 7),
      Home: () => daysOn(at, -weekday), End: () => daysOn(at, 6 - weekday),
      PageUp: () => monthsOn(at, e.shiftKey ? -12 : -1), PageDown: () => monthsOn(at, e.shiftKey ? 12 : 1),
    }
    const to = keys[e.key]?.()
    if (!to) return
    e.preventDefault()
    if (inside(to) === at) return
    walk.current = true
    setAt(inside(to))
  }
  const turn = (months: number, name: string, icon: ReactNode) => {
    const there = monthsOn(at, months).slice(0, 7)
    const off = there < min.slice(0, 7) || there > max.slice(0, 7)
    return <button type="button" className="arrow" aria-label={name} aria-disabled={off} disabled={disabled} onClick={() => { if (!off) setAt(inside(monthsOn(at, months))) }}>{icon}</button>
  }
  return (
    <div ref={box} className="month-pick" role="group" aria-label={label}>
      <header>
        {turn(-1, t('Previous month'), <Back />)}
        <b aria-live="polite">{monthName(month)}</b>
        {turn(1, t('Next month'), <Forward />)}
      </header>
      <div className="weekdays" aria-hidden="true">{[...t('MTWTFSS')].map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="days" onKeyDown={press}>
        {days.map((d, i) => {
          const date = dateOf(d)
          return (
            <button key={date} type="button" tabIndex={date === at ? 0 : -1} disabled={disabled || date < min || date > max} aria-pressed={date === value} aria-current={date === today ? 'date' : undefined}
              aria-label={longDate(date)} style={i === 0 ? { gridColumnStart: empty + 1 } : undefined} onClick={() => onPick(date)}>{i + 1}</button>
          )
        })}
      </div>
      <div className="years">
        {[0, 1, 2, 3].map((n) => Number(min.slice(0, 4)) + n).filter((y) => y <= Number(max.slice(0, 4))).map((y, _, all) => all.length > 1 && (
          <button key={y} type="button" className="word" disabled={disabled} aria-pressed={month.startsWith(String(y))} onClick={() => setAt(inside(monthsOn(at, (y - Number(at.slice(0, 4))) * 12)))}>{y}</button>
        ))}
      </div>
    </div>
  )
}
