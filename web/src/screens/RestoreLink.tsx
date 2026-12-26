import { useState } from 'react'
import { t } from '../lib/words'

/** Shows the link once it is made, ready to copy. The secret is after the #, so it never reaches a server's logs. */
export function RestoreLink({ token }: { token: string }) {
  const [said, setSaid] = useState('')
  const link = `${window.location.origin}/restore#${token}`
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
      <label className="field">{t('Your restore link')}<input readOnly value={link} onFocus={(e) => e.target.select()} /></label>
      <button type="button" className="primary" onClick={() => void copy()}>{t('Copy link')}</button>
      <p role="status">{said}</p>
    </>
  )
}
