import { useEffect, useState } from 'react'
import type { Goal } from '../lib/api'
import { drawPoster } from '../lib/poster'
import { boardYear } from '../lib/progress'
import { saveFile } from '../lib/save'
import { t } from '../lib/words'
import { Check } from './Icons'

/** The board as one picture, for friends or for the lock screen. Goals can be left out. */
export function Share({ goals }: { goals: Goal[] }) {
  const [hidden, setHidden] = useState<string[]>([])
  const [made, setMade] = useState<{ file: File; url: string }>()
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    let url = ''
    const year = boardYear()
    drawPoster(goals.filter((g) => !hidden.includes(g.id)), year).then((blob) => {
      if (!current) return
      url = URL.createObjectURL(blob)
      setMade({ file: new File([blob], `dimmer-${year}.jpg`, { type: 'image/jpeg' }), url })
      setError('')
    }, () => { if (current) setError(t("The picture couldn't be made. Try again.")) })
    return () => {
      current = false
      if (url) URL.revokeObjectURL(url)
      setMade(undefined) // a picture with a goal that was just left out must not be shared
    }
  }, [goals, hidden])

  const canShare = made !== undefined && navigator.canShare?.({ files: [made.file] }) === true
  async function share() {
    try {
      await navigator.share({ files: [made!.file] })
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError(t("Sharing didn't work here. Save the picture instead."))
    }
  }
  return (
    <section className="share">
      <div className="poster" aria-busy={!made && !error}>{made && <img src={made.url} alt={t('Your board as a picture')} />}</div>
      <div className="stack">
        <h1>{t('Your board as a picture')}</h1>
        <p>{t('Send it to friends, or save it as the wallpaper of your phone.')}</p>
        {error && <p role="alert">{error}</p>}
        {canShare && <button className="primary" onClick={() => void share()}>{t('Share picture')}</button>}
        <button className={canShare ? 'secondary' : 'primary'} disabled={!made} onClick={() => saveFile(made!.file, made!.file.name)}>{t('Save picture')}</button>
        <fieldset>
          <legend>{t('Goals on the picture')}</legend>
          {goals.map((g) => {
            const on = !hidden.includes(g.id)
            return <button key={g.id} className="tick" role="checkbox" aria-checked={on} onClick={() => setHidden(on ? [...hidden, g.id] : hidden.filter((id) => id !== g.id))}><i>{on && <Check />}</i>{g.title}</button>
          })}
        </fieldset>
      </div>
    </section>
  )
}
