import { useState } from 'react'
import { ApiError, api, messageOf, type Me } from '../lib/api'
import { renewReminders } from '../lib/push'
import { Banner } from './Banner'
import { InstallSettings } from './InstallApp'
import { Reminders } from './Reminders'

const TIMES = [['07:00', 'Morning'], ['12:00', 'Midday'], ['19:30', 'Evening'], ['21:00', 'Night']] as const

export function Settings({ me, reload }: { me: Me; reload: () => Promise<void> }) {
  const { pushKey } = me
  const [time, setTime] = useState(me.remindAt)
  const [lines, setLines] = useState(() => [0, 1, 2].map((i) => me.boardLines[i] ?? ''))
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
  const savePreferences = (remindAt: string, done: string) => run(async () => {
    if (!remindAt) return 'Pick a time.'
    await api.setPreferences(remindAt, lines)
    await reload()
    return done
  })
  const pickTime = (value: string) => { setTime(value); void savePreferences(value, `Your daily step comes at ${value}.`) }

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
    <>
    <Banner of="settings"><h1>Settings</h1></Banner>
    <div className="narrow stack settings">
      <section className="stack">
        <h2>Reminders</h2>
        <Reminders pushKey={pushKey}>
          <p>Reminders are on for this phone.</p>
          <button className="secondary" onClick={test}>Send a test notification</button>
        </Reminders>
        <p>One time for everything. Dimmer picks the days and the step, by your priorities.</p>
        <div className="row" role="group" aria-label="Time of the daily step">
          {TIMES.map(([value, name]) => <button key={value} className="word" aria-pressed={time === value} onClick={() => pickTime(value)}>{name}, {value}</button>)}
        </div>
        <label className="field">Another time<input type="time" value={time} onChange={(e) => setTime(e.target.value)} onBlur={() => { if (time && time !== me.remindAt) pickTime(time) }} /></label>
      </section>
      <section className="stack">
        <h2>Sentences on your board</h2>
        <p>These join the sentences of your goals.</p>
        {lines.map((line, i) => <input key={i} className="text" aria-label={`Sentence ${i + 1}`} maxLength={60} value={line} onChange={(e) => setLines(lines.map((l, j) => (j === i ? e.target.value : l)))} />)}
        <button className="secondary" onClick={() => void savePreferences(time || me.remindAt, 'Your board is updated.')}>Save sentences</button>
      </section>
      <InstallSettings />
      <section className="stack">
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
    </>
  )
}
