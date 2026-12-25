import { useState } from 'react'
import { ApiError, api, messageOf } from '../lib/api'
import { renewReminders } from '../lib/push'
import { InstallSettings } from './InstallApp'
import { Reminders } from './Reminders'

export function Settings({ pushKey }: { pushKey: string }) {
  const [link, setLink] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  async function run(action: () => Promise<string>) {
    setStatus('')
    setError('')
    try {
      setStatus(await action())
    } catch (e) {
      setError(messageOf(e))
    }
  }

  // After the #, so the secret never reaches a server's logs.
  const showLink = (restore: string) => setLink(`${window.location.origin}/restore#${restore}`)
  const makeLink = () => run(async () => {
    showLink((await api.newRestoreLink()).restore)
    return ''
  })
  const signOutOthers = () => run(async () => {
    showLink((await api.signOutOthers()).restore)
    return 'Other phones are signed out, and the old link is off. Here is your new one.'
  })
  const copy = () => run(async () => {
    try {
      await navigator.clipboard.writeText(link)
      return 'Copied.'
    } catch {
      return 'Select the link above and copy it.'
    }
  })
  const test = () => run(async () => {
    try {
      await api.testPush()
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 409)) throw e
      await renewReminders(pushKey) // the old subscription is dead; get a new one
      await api.testPush()
    }
    return 'Sent. Close Dimmer and try both buttons on the notification.'
  })

  return (
    <div className="narrow stack settings">
      <h1>Settings</h1>
      <section className="stack sheet">
        <h2>Reminders</h2>
        <Reminders pushKey={pushKey}>
          <p>Reminders are on for this phone.</p>
          <button className="secondary" onClick={test}>Send a test notification</button>
        </Reminders>
      </section>
      <InstallSettings />
      <section className="stack sheet">
        <h2>Move to another phone</h2>
        <p>A restore link opens your board on another phone. Anyone who has it can open your board, so keep it private. A new link turns off the old one, but phones that already opened it stay signed in.</p>
        {link && (
          <>
            <label className="field">Your restore link<input readOnly value={link} onFocus={(e) => e.target.select()} /></label>
            <button className="primary" onClick={copy}>Copy link</button>
          </>
        )}
        <button className="secondary" onClick={makeLink}>{link ? 'Make a new link' : 'Make a restore link'}</button>
        <p>Lost a phone, or shared the link by mistake? A phone without a connection keeps showing the last board until it goes online.</p>
        <button className="secondary" onClick={signOutOthers}>Sign out other phones</button>
      </section>
      <p role="status">{status}</p>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
