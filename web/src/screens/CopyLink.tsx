import { useState } from 'react'
import { t } from '../lib/words'

/** A secret address, ready to copy. */
export function CopyLink({ label, link }: { label: string; link: string }) {
  const [said, setSaid] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setSaid(t('Copied.'))
    } catch {
      setSaid(t('Select the link above and copy it.'))
    }
  }
  return (
    <>
      <label className="field">{label}<input readOnly value={link} onFocus={(e) => e.target.select()} /></label>
      <button type="button" className="primary" onClick={() => void copy()}>{t('Copy link')}</button>
      <p role="status">{said}</p>
    </>
  )
}
