import { t } from '../lib/words'

/** Goes between the goals and how far they are. */
export function Switch({ on, onChange }: { on: 'plan' | 'progress'; onChange: (to: 'plan' | 'progress') => void }) {
  return (
    <div className="switch" role="group" aria-label={t('Show')}>
      <button aria-pressed={on === 'plan'} onClick={() => onChange('plan')}>{t('My goals')}</button>
      <button aria-pressed={on === 'progress'} onClick={() => onChange('progress')}>{t('Am I closer?')}</button>
    </div>
  )
}
