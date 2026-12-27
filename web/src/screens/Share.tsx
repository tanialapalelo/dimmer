import { useEffect, useMemo, useRef, useState } from 'react'
import type { Goal } from '../lib/api'
import { useDrag } from '../lib/drag'
import { HEIGHT_STEP, LEAST_HEIGHT, MOST_HEIGHT, arrangedPins, resized, titleOf, toSaved, trade, type Pin } from '../lib/pins'
import { SHAPES, drawPoster, firstPins, refit, tilesFor, type Frame, type Loaded, type Shape } from '../lib/poster'
import { boardYear } from '../lib/progress'
import { saveFile } from '../lib/save'
import { saveLook, savedLook, type Look } from '../lib/saved'
import { t } from '../lib/words'
import { Check } from './Icons'

const NAMES = { phone: 'Phone', post: 'Post', square: 'Square', laptop: 'Laptop' } as const

/** What is on the picture, what could be, and what was taken off by hand. */
interface Pins { shown: Pin[]; spare: Pin[]; off: Pin[] }
interface Edited extends Pins { at: string } // the shape and size it was made for

interface Props {
  goals: Goal[]
  lines: string[]
  photos: string[]
  on: Pin[] // the board as it is now, to start from
  off: Pin[]
}

const frameOf = ({ shape, more, year }: Look): Frame => {
  const { columns, least, most } = SHAPES[shape]
  return { shape, year, columns: Math.min(most, Math.max(least, columns + more)) }
}

const placeOf = ({ shape, columns }: Frame) => `${shape}-${columns}`

/** The board as one picture, for friends or for the lock screen. Changing it leaves the board alone. */
export function Share({ goals, lines, photos, on, off }: Props) {
  const [look, setLook] = useState(savedLook)
  const frame = useMemo(() => frameOf(look), [look])
  const [edited, setEdited] = useState<Edited | undefined>(() => {
    if (!look.pins) return
    const all = arrangedPins(look.pins.all, goals, lines, photos)
    const [known, shown] = [new Set(look.pins.all.map((p) => p.id)), new Set(look.pins.shown)]
    const on = all.on.filter((p) => known.has(p.id))
    // What is new since then counts as taken off, so nothing gets on the picture by itself.
    const fresh = all.on.filter((p) => !known.has(p.id) && p.kind !== 'way')
    return { at: look.pins.at, shown: on.filter((p) => shown.has(p.id)), spare: on.filter((p) => !shown.has(p.id)), off: [...fresh, ...all.off] }
  })
  const pins = useMemo<Pins>(() => {
    if (edited) return { ...refit(edited, frame, edited.shown.length > 0 && edited.at === placeOf(frame)), off: edited.off }
    const pictures = (pins: Pin[]) => pins.filter((p) => p.kind !== 'way') // how far someone is stays with them
    return { ...firstPins(pictures(on), frame), off: pictures(off) }
  }, [edited, frame, on, off])
  const [chosen, setChosen] = useState<string>()
  const [made, setMade] = useState<{ file: File; url: string; of: unknown }>()
  const [error, setError] = useState('')
  const loaded = useRef<Loaded>(new Map())
  const { width, height } = SHAPES[look.shape]
  const picture = useMemo(() => ({ shown: pins.shown, frame }), [pins.shown, frame])
  const ready = made?.of === picture // an older picture may still have something on it that was just taken off
  const pin = pins.shown.find((p) => p.id === chosen)

  useEffect(() => {
    let current = true
    const year = boardYear()
    drawPoster(picture.shown, picture.frame, year, loaded.current).then((blob) => {
      if (!current) return
      setMade({ file: new File([blob], `dimmer-${year}.jpg`, { type: 'image/jpeg' }), url: URL.createObjectURL(blob), of: picture })
      setError('')
    }, () => { if (current) setError(t("The picture couldn't be made. Try again.")) })
    return () => { current = false }
  }, [picture])
  useEffect(() => () => { if (made) URL.revokeObjectURL(made.url) }, [made])
  useEffect(() => {
    if (!chosen) return
    const leave = (e: KeyboardEvent) => { if (e.key === 'Escape') setChosen(undefined) }
    window.addEventListener('keydown', leave)
    return () => window.removeEventListener('keydown', leave)
  }, [chosen])

  function change(next: Partial<Look>) {
    const kept = { ...look, ...next }
    setLook(kept)
    saveLook(kept)
    setChosen((old) => (next.pins ? old : undefined))
  }
  function save(next: Pins) {
    const at = placeOf(frame)
    setEdited({ ...next, at })
    change({ pins: { at, shown: next.shown.map((p) => p.id), all: toSaved([...next.shown, ...next.spare], next.off) } })
  }
  const startOver = () => { setEdited(undefined); change({ pins: undefined }) }
  const place = (a: string, b: string) => { save({ ...pins, shown: trade(pins.shown, a, b) }); setChosen(undefined) }
  const tap = (id: string) => (chosen && chosen !== id ? place(chosen, id) : setChosen(chosen === id ? undefined : id))
  const drag = useDrag(setChosen, place)
  const takeOff = (p: Pin) => { save({ ...pins, shown: pins.shown.filter((o) => o !== p), off: [p, ...pins.off] }); setChosen(undefined) }
  /** In the place of the chosen one, or else as the first. */
  function putOn(p: Pin) {
    const rest = { spare: pins.spare.filter((o) => o !== p), off: pins.off.filter((o) => o !== p) }
    if (pin) save({ shown: pins.shown.map((o) => (o === pin ? { ...p, height: pin.height } : o)), spare: rest.spare, off: [pin, ...rest.off] })
    else save({ shown: [p, ...pins.shown], ...rest })
    setChosen(undefined)
  }

  const canShare = made !== undefined && navigator.canShare?.({ files: [made.file] }) === true
  async function share() {
    try {
      await navigator.share({ files: [made!.file] })
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError(t("Sharing didn't work here. Save the picture instead."))
    }
  }
  const { least, most } = SHAPES[look.shape]
  const waiting = [...pins.off, ...pins.spare]
  const part = (n: number, of: number) => `${(n / of) * 100}%`
  return (
    <section className="share" data-chosen={pin !== undefined}>
      <div className="poster" aria-busy={!ready && !error} style={{ aspectRatio: `${width} / ${height}`, width: `min(100%, ${look.shape === 'phone' ? 360 : 620}px, max(100dvh - 290px, 400px) * ${width / height})` }}>
        {made && <img src={made.url} alt={t('Your board as a picture')} />}
        <ul aria-label={t('On the picture')}>
          {tilesFor(pins.shown, frame).map((tile) => (
            <li key={tile.pin.id} {...drag(tile.pin.id)} style={{ left: part(tile.x, width), top: part(tile.y, height), width: part(tile.width, width), height: part(tile.height, height) }}>
              <button aria-pressed={tile.pin.id === chosen} aria-label={titleOf(tile.pin)} onClick={() => tap(tile.pin.id)} />
            </li>
          ))}
        </ul>
      </div>
      <div className="stack">
        <h1>{t('Your board as a picture')}</h1>
        <p>{t('Tap something on the picture to move, resize or replace it. Your board stays as it is.')}</p>
        <div className="row" role="group" aria-label={t('Shape')}>
          {(Object.keys(SHAPES) as Shape[]).map((shape) => <button key={shape} className="word" aria-pressed={look.shape === shape} onClick={() => change({ shape, more: 0 })}>{t(NAMES[shape])}</button>)}
        </div>
        <div className="row">
          <button className="word" disabled={frame.columns <= least} onClick={() => change({ more: look.more - 1 })}>{t('Bigger photos')}</button>
          <button className="word" disabled={frame.columns >= most} onClick={() => change({ more: look.more + 1 })}>{t('More photos')}</button>
        </div>
        <button className="tick" role="checkbox" aria-checked={look.year} onClick={() => change({ year: !look.year })}><i>{look.year && <Check />}</i>{t('Show the year')}</button>
        {error && <p role="alert">{error}</p>}
        <div className="row">
          {canShare && <button className="primary" disabled={!ready} onClick={() => void share()}>{t('Share picture')}</button>}
          <button className={canShare ? 'secondary' : 'primary'} disabled={!ready} onClick={() => saveFile(made!.file, made!.file.name)}>{t('Save picture')}</button>
          {look.pins && <button className="secondary" onClick={startOver}>{t('Same as my board again')}</button>}
        </div>
      </div>
      {waiting.length > 0 && (
        <section className="stack spare">
          <h2>{t('Not on the picture')}</h2>
          <p>{pin ? t('Tap one to put it in the place you chose.') : t('Tap one to add it.')}</p>
          <ul className="tiles">
            {waiting.map((p) => <li key={p.id}><button onClick={() => putOn(p)} aria-label={t('Put on the picture: {name}', { name: titleOf(p) })}>{'src' in p && <img src={p.src} alt="" loading="lazy" />}{p.kind !== 'photo' && <b>{titleOf(p)}</b>}</button></li>)}
          </ul>
        </section>
      )}
      {pin && (
        <div className="tools" role="group" aria-label={t('Change the picture')}>
          <p aria-live="polite">{t('Tap another to trade places.')}</p>
          <div className="row">
            <button className="secondary" disabled={pin.height <= LEAST_HEIGHT} onClick={() => save({ ...pins, shown: resized(pins.shown, pin.id, -HEIGHT_STEP) })}>{t('Shorter')}</button>
            <button className="secondary" disabled={pin.height >= MOST_HEIGHT} onClick={() => save({ ...pins, shown: resized(pins.shown, pin.id, HEIGHT_STEP) })}>{t('Taller')}</button>
            <button className="secondary" disabled={pins.shown.length === 1} onClick={() => takeOff(pin)}>{t('Take off')}</button>
            <button className="primary" onClick={() => setChosen(undefined)}>{t('Done')}</button>
          </div>
        </div>
      )}
    </section>
  )
}
