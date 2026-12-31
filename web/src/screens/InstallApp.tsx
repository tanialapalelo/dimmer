import { useState } from 'react'
import { askToInstall, useInstall } from '../lib/install'
import { t } from '../lib/words'
import { Panel } from './Panel'

const LATER = 'dimmer-install-later'

function askedBefore(): boolean {
  try {
    return localStorage.getItem(LATER) !== null
  } catch {
    return true // could not remember a "Not now", so don't ask
  }
}

/** Offers to install once, as a notice on the board. */
export function InstallNotice() {
  const state = useInstall()
  const [later, setLater] = useState(askedBefore)
  if (state !== 'ready' || later) return null

  function notNow() {
    setLater(true)
    try {
      localStorage.setItem(LATER, '1')
    } catch {
      // Storage is full: the offer comes back next time.
    }
  }
  return (
    <section className="notice stack" aria-label={t('Install')}>
      <p>{t('Keep Dimmer on your home screen, like any other app.')}</p>
      <button className="secondary" onClick={() => void askToInstall()}>{t('Install Dimmer')}</button>
      <button className="plain" onClick={notNow}>{t('Not now')}</button>
    </section>
  )
}

/** The same offer in Settings, always there, with help for every browser. */
export function InstallSettings() {
  const state = useInstall()
  if (state === 'installed') return null
  return (
    <Panel look="install" title={t('Install')}>
      {state === 'ready' && (
        <>
          <p>{t('Dimmer opens from your home screen, without the browser around it.')}</p>
          <button className="secondary" onClick={() => void askToInstall()}>{t('Install Dimmer')}</button>
        </>
      )}
      {state === 'iphone' && <p>{t('Make a restore link below and copy it. Then tap Share (it may be under the … button), choose Add to Home Screen, open Dimmer from there and paste the link.')}</p>}
      {state === 'manual' && <p>{t("If Dimmer isn't on your home screen yet, open your browser's menu and choose Install app or Add to Home screen.")}</p>}
    </Panel>
  )
}
