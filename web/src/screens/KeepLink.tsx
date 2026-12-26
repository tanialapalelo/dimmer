import { t } from '../lib/words'
import { Banner } from './Banner'
import { RestoreLink } from './RestoreLink'

/** Comes right after joining: without a password, this link is the only way back. */
export function KeepLink({ token, onDone }: { token: string; onDone: () => void }) {
  return (
    <main className="page">
      <Banner of="settings"><h1>{t('Keep this link')}</h1></Banner>
      <div className="narrow stack">
        <p>{t('Dimmer has no password. This link is your key: with it you open your board on another phone, or again on this one.')}</p>
        <p>{t('Save it where only you can see it, like your notes or a chat with yourself. Anyone who has it can open your board.')}</p>
        <RestoreLink token={token} />
        <button className="secondary" onClick={onDone}>{t('I saved it, go on')}</button>
      </div>
    </main>
  )
}
