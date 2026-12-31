import { dateOf } from '../lib/month'
import { longDate } from '../lib/progress'
import { t, type Text } from '../lib/words'
import { DateInput } from './DatePick'

const ENDS: [number, Text][] = [[3, 'End of March'], [6, 'End of June'], [9, 'End of September'], [12, 'End of December']]

/** The next time each quarter ends, soonest first. Closer than two weeks is too soon for a goal. */
function quarters(now = new Date()): { label: Text; date: string }[] {
  const soon = dateOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 14))
  return ENDS.map(([month, label]) => {
    const date = dateOf(new Date(now.getFullYear(), month, 0))
    return { label, date: date >= soon ? date : dateOf(new Date(now.getFullYear() + 1, month, 0)) }
  }).sort((a, b) => (a.date < b.date ? -1 : 1))
}

/** By when, with one tap for the end of a quarter. */
export function Deadline({ value, onChange }: { value: string | null; onChange: (date: string | null) => void }) {
  return (
    <fieldset className="stack">
      <legend>{t('By when?')}</legend>
      <div className="row">
        {quarters().map(({ label, date }) => <button key={date} type="button" className="word" aria-pressed={value === date} onClick={() => onChange(date)}>{t(label)}</button>)}
        <button type="button" className="word" aria-pressed={value === null} onClick={() => onChange(null)}>{t('No end date')}</button>
      </div>
      <div className="own-date">
        <span>{value ? longDate(value) : t('Or a date of your own:')}</span>
        <DateInput label={t('A date of your own')} value={value ?? ''} onPick={onChange} />
      </div>
    </fieldset>
  )
}
