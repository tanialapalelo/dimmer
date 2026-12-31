import { useState } from 'react'
import { messageOf } from '../lib/api'
import { t } from '../lib/words'
import { Banner } from './Banner'
import { Panel } from './Panel'
import { Reminders } from './Reminders'
import { RestoreLink } from './RestoreLink'

/** Comes right after the first goals: the reminder that makes Dimmer work, and the only way back to the board. */
export function KeepLink({ token, pushKey, remindAt, onDone, onMake, onLater }: {
  token?: string // missing when the app was closed before the link was saved
  pushKey: string
  remindAt: string
  onDone: () => void
  onMake: () => Promise<void>
  onLater: () => void
}) {
  const [error, setError] = useState('')
  return (
    <main className="page">
      <Banner of="settings"><h1>{t('Your board is ready')}</h1></Banner>
      <div className="settings">
        <Panel look="reminders" title={t('Let it come to you')}>
          <p>{t('One message a day with your next step, at {time}. You can change the time in Settings.', { time: remindAt })}</p>
          <Reminders pushKey={pushKey}><p role="status">{t('Reminders are on for this phone.')}</p></Reminders>
        </Panel>
        <Panel look="link" title={t('Keep this link')}>
          <p>{t('Dimmer has no password. This link is your key: with it you open your board on another phone, or again on this one.')}</p>
          <p>{t('Save it where only you can see it, like your notes or a chat with yourself. Anyone who has it can open your board.')}</p>
          {token ? (
            <>
              <RestoreLink token={token} />
              <button className="secondary" onClick={onDone}>{t('I saved it, go on')}</button>
            </>
          ) : (
            <>
              <button className="primary" onClick={() => { setError(''); onMake().catch((e: unknown) => setError(messageOf(e))) }}>{t('Make my link')}</button>
              <button className="secondary" onClick={onLater}>{t('Not now')}</button>
              {error && <p role="alert">{error}</p>}
            </>
          )}
        </Panel>
      </div>
    </main>
  )
}
