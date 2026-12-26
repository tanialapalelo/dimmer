import { language, setLanguage, t, type Language as Code } from '../lib/words'

const NAMES: [Code, string][] = [['en', 'English'], ['id', 'Bahasa Indonesia']]

/** Changes the language at once. onPick saves it for the notifications too. */
export function Language({ onPick }: { onPick?: (language: Code) => Promise<void> }) {
  return (
    <div className="switch" role="group" aria-label={t('Language')}>
      {NAMES.map(([code, name]) => <button key={code} type="button" lang={code} aria-pressed={language() === code} onClick={() => { setLanguage(code); void onPick?.(code) }}>{name}</button>)}
    </div>
  )
}
