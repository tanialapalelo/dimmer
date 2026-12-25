import { useState } from 'react'
import { api, messageOf } from '../lib/api'
import { forgetBoard } from '../lib/saved'

export function Restore({ token, onLeave }: { token: string; onLeave: () => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function open() {
    setBusy(true)
    setError('')
    try {
      await api.restore(token)
      forgetBoard() // this phone may have shown another one
      onLeave()
    } catch (e) {
      setError(messageOf(e))
      setBusy(false)
    }
  }

  return (
    <main className="page narrow">
      <div className="stack sheet">
      <h1>Open your board</h1>
      <p>Your goals, photos and steps will appear on this phone. Your other phone keeps working.</p>
      <p>If this phone already has a different board, save that board's restore link first.</p>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy} onClick={open}>Open my board here</button>
      <button className="secondary" onClick={onLeave}>Cancel</button>
      </div>
    </main>
  )
}
