import { useState } from 'react'
import { api, messageOf } from '../lib/api'
import { forgetBoard, linkChanged } from '../lib/saved'
import { t } from '../lib/words'

export function Restore({ token, onLeave }: { token: string; onLeave: () => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function open() {
    setBusy(true)
    setError('')
    try {
      await api.restore(token)
      forgetBoard() // this phone may have shown another one
      linkChanged()
      onLeave()
    } catch (e) {
      setError(messageOf(e))
      setBusy(false)
    }
  }

  return (
    <main className="page narrow">
      <div className="stack">
      <h1>{t('Open your board')}</h1>
      <p>{t('Your goals, photos and steps will appear on this phone. Your other phone keeps working.')}</p>
      <p className="notice">{t('Only go on if you made this link yourself. Someone who sent it to you can see what you add to that board.')}</p>
      <p>{t("If this phone already has a different board, save that board's restore link first.")}</p>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy} onClick={open}>{t('Open my board here')}</button>
      <button className="secondary" onClick={onLeave}>{t('Cancel')}</button>
      </div>
    </main>
  )
}
