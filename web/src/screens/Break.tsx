import { useState, type FormEvent } from 'react'
import { api, messageOf } from '../lib/api'
import { dateOf } from '../lib/month'
import { shortDate } from '../lib/progress'
import { t } from '../lib/words'
import { DateInput } from './DatePick'

const inDays = (days: number) => { const d = new Date(); return dateOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days)) }

interface Props {
  disabled: boolean
  onChange: () => Promise<void> // after it was saved
}

function useSaving(onChange: () => Promise<void>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await action()
      await onChange()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, save }
}

/** Asks how long a break lasts. */
export function TakeBreak({ disabled, onChange }: Props) {
  const [asking, setAsking] = useState(false)
  const [until, setUntil] = useState(() => inDays(6))
  const { busy, error, save } = useSaving(onChange)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    void save(() => api.startBreak(until))
  }
  if (!asking) return <button className="secondary" disabled={disabled} onClick={() => setAsking(true)}>{t('Take a break')}</button>
  return (
    <form className="stack" aria-label={t('Take a break')} onSubmit={submit} noValidate>
      <p>{t('Holiday, sick, or just tired? No steps and no reminders until then, and your streak waits.')}</p>
      <div className="own-date"><span>{t('Last day of your break')}</span><DateInput label={t('Last day of your break')} value={until} min={inDays(0)} max={inDays(91)} onPick={setUntil} /></div>
      {error && <p role="alert">{error}</p>}
      <div className="row">
        <button className="primary" disabled={busy || disabled}>{t('Start my break')}</button>
        <button type="button" className="secondary" onClick={() => setAsking(false)}>{t('Cancel')}</button>
      </div>
    </form>
  )
}

/** Shown while a break is running. */
export function OnBreak({ until, disabled, onChange }: Props & { until: string }) {
  const { busy, error, save } = useSaving(onChange)
  return (
    <section className="notice stack" aria-label={t('Your break')}>
      <p>{t('You are on a break until {date}. No steps, no reminders, and your streak waits.', { date: shortDate(until) })}</p>
      {error && <p role="alert">{error}</p>}
      <button className="secondary" disabled={busy || disabled} onClick={() => void save(api.endBreak)}>{t("I'm back")}</button>
    </section>
  )
}
