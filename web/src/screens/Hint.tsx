import { useHint } from '../lib/hints'
import { t, type Text } from '../lib/words'

const HINTS = {
  today: 'Tap a line when it is done. That is all you have to do here.',
  goals: 'Tap a goal to see its days or steps. Everything in it can be changed.',
  board: 'Tap what has an arrow to open its goal. The rest is there to look at.',
  progress: 'Here you only look back. You tick and fill in everything on Today.',
  settings: 'Choose when your reminder comes. The rest can stay as it is.',
} as const satisfies Record<string, Text>

/** One short hint for a screen, the first time someone opens it. */
export function Hint({ of }: { of: keyof typeof HINTS }) {
  const [shown, close] = useHint(of)
  if (!shown) return null
  return <aside className="hint" aria-label={t('Hint')}><p>{t(HINTS[of])}</p><button type="button" className="word" onClick={close}>{t('Got it')}</button></aside>
}
