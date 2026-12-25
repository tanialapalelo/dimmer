import { useState } from 'react'
import { askToInstall, useInstall } from '../lib/install'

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
    <section className="notice stack" aria-label="Install">
      <p>Keep Dimmer on your home screen, like any other app.</p>
      <button className="secondary" onClick={() => void askToInstall()}>Install Dimmer</button>
      <button className="plain" onClick={notNow}>Not now</button>
    </section>
  )
}

/** The same offer in Settings, always there, with help for every browser. */
export function InstallSettings() {
  const state = useInstall()
  if (state === 'installed') return null
  return (
    <section className="stack sheet">
      <h2>Install</h2>
      {state === 'ready' && (
        <>
          <p>Dimmer opens from your home screen, without the browser around it.</p>
          <button className="secondary" onClick={() => void askToInstall()}>Install Dimmer</button>
        </>
      )}
      {state === 'iphone' && <p>Make a restore link below and copy it. Then tap Share (it may be under the … button), choose Add to Home Screen, open Dimmer from there and paste the link.</p>}
      {state === 'manual' && <p>If Dimmer isn't on your home screen yet, open your browser's menu and choose Install app or Add to Home screen.</p>}
    </section>
  )
}
