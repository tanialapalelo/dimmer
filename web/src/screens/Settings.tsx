import { useState } from 'react'
import { api, messageOf } from '../lib/api'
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

  const makeLink = () => run(async () => {
    const { restore } = await api.newRestoreLink()
    // After the #, so the secret never reaches a server's logs.
    setLink(`${window.location.origin}/restore#${restore}`)
    return ''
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
    await api.testPush()
    return 'Sent. Close Dimmer and try both buttons on the notification.'
  })

  return (
    <div className="narrow stack settings">
      <h1>Settings</h1>
      <section className="stack">
        <h2>Reminders</h2>
        <Reminders pushKey={pushKey}>
          <p>Reminders are on for this phone.</p>
          <button className="secondary" onClick={test}>Send a test notification</button>
        </Reminders>
      </section>
      <section className="stack">
        <h2>Move to another phone</h2>
        <p>A restore link opens your board on another phone. Anyone who has it can open your board, so keep it private. A new link turns off the old one.</p>
        {link && (
          <>
            <label className="field">Your restore link<input readOnly value={link} onFocus={(e) => e.target.select()} /></label>
            <button className="primary" onClick={copy}>Copy link</button>
          </>
        )}
        <button className="secondary" onClick={makeLink}>{link ? 'Make a new link' : 'Make a restore link'}</button>
      </section>
      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
