import { useEffect, useState, type ReactNode } from 'react'
import { messageOf } from '../lib/api'
import { enableReminders, reminderState, type ReminderState } from '../lib/push'
import { t } from '../lib/words'

/** Shows how to get reminders on this phone; children appear once they are on. */
export function Reminders({ pushKey, children }: { pushKey: string; children?: ReactNode }) {
  const [state, setState] = useState<ReminderState>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let current = true
    const check = () => { reminderState().then((s) => { if (current) setState(s) }, () => {}) }
    check()
    // Notifications may have been allowed in the browser's settings meanwhile.
    document.addEventListener('visibilitychange', check)
    return () => {
      current = false
      document.removeEventListener('visibilitychange', check)
    }
  }, [])

  async function turnOn() {
    setError('')
    setBusy(true) // the first time on a phone can take half a minute
    try {
      setState(await enableReminders(pushKey))
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  if (state === undefined) return null
  if (state === 'on') return <>{children}</>
  return (
    <section className="notice stack" aria-label={t('Reminders')}>
      {state === 'off' && (
        <>
          <p>{t('Dimmer works best when it comes to you, once a day.')}</p>
          <button className="secondary" disabled={busy} onClick={turnOn}>{busy ? t('Turning on…') : t('Turn on reminders')}</button>
        </>
      )}
      {state === 'blocked' && <p>{t("Notifications are blocked. Open your browser's settings for this site, allow notifications, then come back.")}</p>}
      {state === 'unsupported' && <p>{t("This browser can't show reminders. On iPhone, add Dimmer to your home screen first.")}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
