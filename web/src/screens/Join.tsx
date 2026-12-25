import { useState, type FormEvent } from 'react'
import { api, messageOf } from '../lib/api'

export function Join({ onJoined }: { onJoined: () => Promise<void> }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await api.join(code.trim(), Intl.DateTimeFormat().resolvedOptions().timeZone)
      await onJoined()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="page narrow">
      <form className="stack" onSubmit={submit}>
        <h1>Dimmer</h1>
        <p>One small step a day toward your goals, sized to your energy.</p>
        <label className="field">
          Invite code
          <input value={code} onChange={(e) => setCode(e.target.value)} required autoComplete="off" autoCapitalize="none" spellCheck={false} />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>Join</button>
        <p className="soft">Already have a board? Open your restore link on this phone.</p>
      </form>
    </main>
  )
}
