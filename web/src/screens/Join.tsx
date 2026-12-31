import { useState, type FormEvent } from 'react'
import { api, messageOf } from '../lib/api'
import { useInstall } from '../lib/install'
import { language, t } from '../lib/words'
import { Front } from './Front'
import { Language } from './Language'

export function Join({ onJoined }: { onJoined: (restore?: string) => Promise<void> }) {
  const iphone = useInstall() === 'iphone'
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      // An installed app on iPhone can't open links, so a restore link works here too.
      const link = /\/restore#([\w-]+)/.exec(code)?.[1]
      if (link) {
        await api.restore(link)
        return await onJoined()
      }
      const { restore } = await api.join(code.trim(), Intl.DateTimeFormat().resolvedOptions().timeZone, language())
      await onJoined(restore)
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Front>
      <form className="stack" onSubmit={submit}>
        <p>{t('Put what you want on a board of pictures. Dimmer breaks it into small steps, picks the days and fits them to your energy.')}</p>
        {iphone && <p className="notice">{t('On iPhone, install Dimmer first: tap Share (it may be under the … button), then Add to Home Screen, and join from there. Reminders only work that way.')}</p>}
        <label className="field">
          {t('Invite code or restore link')}
          <input value={code} onChange={(e) => setCode(e.target.value)} required autoComplete="off" autoCapitalize="none" spellCheck={false} />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{t('Join')}</button>
        <p className="soft">{t('Dimmer is by invitation for now. Already have a board? Paste its restore link above, and only use a link you made yourself.')}</p>
        <Language />
        <p className="soft">{t('Your goals are only for you.')} <a href="/privacy">{t('What Dimmer saves')}</a></p>
      </form>
    </Front>
  )
}
