import { weekday } from '../lib/month'
import { t } from '../lib/words'

const DAYS = [1, 2, 3, 4, 5, 6, 7]
interface Props {
  legend: string
  days: number[] // that are on now
  own: boolean // the person chose them
  onChange: (days: number[]) => void // empty lets Dimmer choose
}

/** The days of a habit, as seven buttons. */
export function Days({ legend, days, own, onChange }: Props) {
  const toggle = (d: number) => onChange(days.includes(d) ? days.filter((o) => o !== d) : [...days, d].sort())
  return (
    <fieldset className="stack">
      <legend>{legend}</legend>
      <div className="seven">
        {DAYS.map((d) => <button key={d} type="button" className="word" name={d === 1 ? 'days' : undefined} aria-label={weekday(d)} aria-pressed={days.includes(d)} aria-disabled={days.length === 1 && days[0] === d} onClick={() => { if (days.length > 1 || days[0] !== d) toggle(d) }}>{weekday(d, 'short')}</button>)}
      </div>
      <p className="soft" role="status">
        {own ? t('You chose these days. They stay as they are.') : t('Dimmer chose these days, next to your other goals. Tap to change them.')}
        {own && <> <button type="button" className="link" onClick={() => onChange([])}>{t('Let Dimmer choose')}</button></>}
      </p>
    </fieldset>
  )
}
