import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { api, messageOf, type Goal } from '../lib/api'
import { t } from '../lib/words'

/** A sentence about a finished step, to read back later. */
export function Note({ goal, day, disabled, onSaved }: { goal: Goal; day: string; disabled: boolean; onSaved: (note: string) => void }) {
  const [text, setText] = useState<string>() // while writing
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [wrote, setWrote] = useState(false) // so the keyboard goes back to the button afterwards
  const clean = (typed: string) => typed.replace(/\s+/g, ' ').trim()

  // Someone who goes elsewhere, or is still writing at midnight, keeps what they typed.
  const unsaved = useRef<() => void>(undefined)
  useEffect(() => {
    const note = clean(text ?? '')
    unsaved.current = !busy && note && note !== goal.note ? () => { api.setNote(goal.id, day, note).then(() => onSaved(note)).catch(() => {}) } : undefined
  })
  useEffect(() => () => unsaved.current?.(), [])
  const open = () => { setText(goal.note); setWrote(true) }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || text === undefined) return
    const note = clean(text)
    setBusy(true)
    setError('')
    try {
      if (note !== goal.note) {
        await api.setNote(goal.id, day, note)
        onSaved(note)
      }
      setText(undefined)
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }
  // It is one line, so Enter saves it.
  const enter = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    event.currentTarget.form?.requestSubmit()
  }

  if (text === undefined) {
    return goal.note
      ? <button className="note" autoFocus={wrote} disabled={disabled} onClick={open} aria-label={`${t('Change your note')}: ${goal.note}`}>{goal.note}</button>
      : <button className="act" autoFocus={wrote} disabled={disabled} onClick={open} aria-label={`${t('Write a note')}: ${goal.title}`}>{t('Write a note')}</button>
  }
  return (
    <form className="note-form" onSubmit={submit}>
      <textarea className="text" autoFocus rows={2} maxLength={240} enterKeyHint="done" aria-label={`${t('How did it go?')} ${goal.title}`} placeholder={t('How did it go?')} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={enter} />
      <div className="row">
        <button className="primary" disabled={busy || disabled}>{t('Save')}</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => { setText(undefined); setError('') }}>{t('Cancel')}</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}
