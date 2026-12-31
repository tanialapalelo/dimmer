import { CURRENCIES, isCurrency, type Currency } from '../lib/currency'
import { t } from '../lib/words'

/** In which money a goal counts. All of them are in sight. */
export function Money({ value, onPick, onOther }: { value: string; onPick: (currency: Currency) => void; onOther?: (unit: string) => void }) {
  return (
    <div className="money" role="group" aria-label={t('Currency')}>
      <span className="soft" aria-hidden="true">{t('Currency')}</span>
      {CURRENCIES.map((c) => <button key={c} type="button" className="word" aria-pressed={value === c} onClick={() => onPick(c)}>{c}</button>)}
      {onOther && <input className="text" name="unit" maxLength={12} aria-label={t('Another currency')} placeholder={t('Another')} value={isCurrency(value) ? '' : value} onChange={(e) => onOther(e.target.value)} />}
    </div>
  )
}
