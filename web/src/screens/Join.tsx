import { useState, type FormEvent } from 'react'
import { api, messageOf } from '../lib/api'
import { useInstall } from '../lib/install'
import { language, t } from '../lib/words'
import { Front } from './Front'
import { Language } from './Language'

/** The way in: a new board with one tap, or the link of a board someone already has. */
export function Join({ onJoined }: { onJoined: (restore?: string) => Promise<void> }) {
  const iphone = useInstall() === 'iphone'
  const [link, setLink] = useState('')
  const [error, setError] = useState<{ at: 'start' | 'link'; text: string }>()
  const [busy, setBusy] = useState(false)

  async function run(at: 'start' | 'link', enter: () => Promise<string | undefined>) {
    if (busy) return
    setBusy(true)
    setError(undefined)
    try {
      await onJoined(await enter())
    } catch (e) {
      setError({ at, text: messageOf(e) })
    } finally {
      setBusy(false)
    }
  }
  const start = () => run('start', async () => (await api.join(Intl.DateTimeFormat().resolvedOptions().timeZone, language())).restore)
  // An installed app on iPhone can't open links, so a link can be pasted too.
  const open = (event: FormEvent) => {
    event.preventDefault()
    const token = /\/restore#([\w-]+)/.exec(link)?.[1]
    if (!token) return setError({ at: 'link', text: t('That is not a restore link. It has /restore# in it.') })
    void run('link', async () => { await api.restore(token); return undefined })
  }

  return (
    <Front>
      <p>{t('Put what you want on a board of pictures. Dimmer breaks it into small steps, picks the days and fits them to your energy.')}</p>
      {iphone && <p className="notice">{t('On iPhone, install Dimmer first: tap Share (it may be under the … button), then Add to Home Screen, and start from there. Reminders only work that way.')}</p>}
      {error?.at === 'start' && <p role="alert">{error.text}</p>}
      <button className="primary" disabled={busy} onClick={() => void start()}>{t('Start my board')}</button>
      <p className="soft">{t('Free, without an account or an email address. Your goals are only for you.')} <a href="/privacy">{t('What Dimmer saves')}</a></p>
      <form className="have stack" onSubmit={open}>
        <label className="field">
          {t('Already have a board? Paste its restore link')}
          <input value={link} onChange={(e) => setLink(e.target.value)} required autoComplete="off" autoCapitalize="none" spellCheck={false} />
        </label>
        {error?.at === 'link' && <p role="alert">{error.text}</p>}
        <button className="secondary" disabled={busy}>{t('Open my board')}</button>
        <p className="soft">{t('Only use a link you made yourself.')}</p>
      </form>
      <Language />
    </Front>
  )
}
