import { useState } from 'react'
import { api, messageOf } from '../lib/api'
import { t, type Text } from '../lib/words'

const ANSWERS = {
  less: ['Too much', 'Done. Each weekly goal now has one day less, if it had more than one. You can change the days in Goals.'],
  right: ['Just right', 'Good. Everything stays as it is.'],
  more: ['Too little', 'Done. Each weekly goal now has one day more. Days you chose yourself stayed as they were.'],
} as const satisfies Record<string, readonly [Text, Text]>
type Answer = keyof typeof ANSWERS

/** Asked once, after the first week: does the plan fit? */
export function Pace({ asks, disabled, onSaved }: { asks: boolean; disabled: boolean; onSaved: () => Promise<void> }) {
  const [said, setSaid] = useState<Answer>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function say(answer: Answer) {
    setBusy(true)
    setError('')
    try {
      await api.setPace(answer)
      setSaid(answer) // before the new plan comes, which no longer asks
      await onSaved()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }
  if (said) return <p className="notice" role="status">{t(ANSWERS[said][1])}</p>
  if (!asks) return null
  return (
    <section className="notice stack" aria-labelledby="pace">
      <h2 id="pace">{t('How does your plan feel so far?')}</h2>
      <div className="answers">{(Object.keys(ANSWERS) as Answer[]).map((a) => <button key={a} className="word" disabled={disabled || busy} onClick={() => void say(a)}>{t(ANSWERS[a][0])}</button>)}</div>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
