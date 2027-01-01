import { useEffect, useMemo, useRef, useState } from 'react'
import type { Arranged, Goal, Me } from '../lib/api'
import { count } from '../lib/count'
import { useArrangement, type Change } from '../lib/arrangement'
import { useColumns } from '../lib/columns'
import { useDrag } from '../lib/drag'
import { colorsOf } from '../lib/ideas'
import { HEIGHT_STEP, LEAST_HEIGHT, MOST_HEIGHT, placed, resized, titleOf, trade, type Pin } from '../lib/pins'
import { SHAPES, drawPoster, fitting, layOut, type Frame, type Loaded, type Shape } from '../lib/poster'
import { boardYear } from '../lib/progress'
import { saveFile } from '../lib/save'
import { saveLook, savedLook, type Look } from '../lib/saved'
import { thisScreen } from '../lib/screen'
import { t } from '../lib/words'
import { Check } from './Icons'

const NAMES = { board: 'Whole board', phone: 'Phone', tablet: 'Tablet', laptop: 'Laptop', story: 'Story', post: 'Post', square: 'Square' } as const

interface Props {
  goals: Goal[]
  me: Me
  board: Arranged
  mixed: Pin[] // how Dimmer has it now, to start from
  checking: boolean // the board may still be an old copy, so nothing can be moved yet
  onChange: Change
}

const frameOf = ({ shape, more, year }: Look, onScreen: number): Frame => {
  if (shape === 'board') return { shape, year, columns: onScreen }
  const { columns, least, most } = SHAPES[shape]
  return { shape, year, columns: Math.min(most, Math.max(least, columns + more)) }
}
/** What hides this pin: its goal with everything of it, or only the pin itself. */
function hiddenBy(pin: Pin, hidden: string[]): string | undefined {
  if ('goal' in pin && pin.goal && hidden.includes(pin.goal.id)) return pin.goal.id
  return hidden.includes(pin.id) ? pin.id : undefined
}
/** Whether a pin may be on the picture. */
const allowed = (pin: Pin, look: Look) => !hiddenBy(pin, look.hidden) && (look.progress || pin.kind !== 'way')

/** The board as one picture, for friends or for the lock screen. It has the same arrangement as the board. */
export function Share({ goals, me, board, mixed, checking, onChange }: Props) {
  const [saveError, setSaveError] = useState('')
  const [error, setError] = useState('') // about the picture
  const { pins, unsaved, save, retry } = useArrangement({ goals, me, board, mixed, onChange, onError: setSaveError })
  const [look, setLook] = useState(savedLook)
  const [chosen, setChosen] = useState<string>()
  const [made, setMade] = useState<{ file: File; url: string; of: unknown }>()
  const loaded = useRef<Loaded>(new Map())
  const onScreen = useColumns()
  const picture = useMemo(() => {
    const frame = frameOf(look, onScreen)
    const visible = pins.on.filter((p) => allowed(p, look))
    const n = fitting(visible, frame)
    return { frame, shown: visible.slice(0, n), rest: visible.slice(n), colors: colorsOf(goals), ...layOut(visible.slice(0, n), frame) }
  }, [pins.on, look, onScreen, goals])
  const { frame, shown, rest, tiles, width, height } = picture
  const ready = made?.of === picture // an older picture may still have something on it that was just hidden
  const pin = shown.find((p) => p.id === chosen)

  useEffect(() => {
    let current = true
    const year = boardYear()
    drawPoster(picture.shown, picture.frame, year, picture.colors, loaded.current).then((blob) => {
      if (!current) return
      setError('')
      setMade({ file: new File([blob], `dimmer-${year}.jpg`, { type: 'image/jpeg' }), url: URL.createObjectURL(blob), of: picture })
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
    setChosen(undefined)
  }
  const place = (a: string, b: string) => { save({ ...pins, on: trade(pins.on, a, b) }); setChosen(undefined) }
  const tap = (id: string) => (chosen && chosen !== id ? place(chosen, id) : setChosen(chosen === id ? undefined : id))
  const drag = useDrag(setChosen, place)
  const size = (by: number) => save({ ...pins, on: resized(pins.on, pin!.id, by) })
  /** In the place of the chosen one, or else at the top. */
  function putOn(p: Pin) {
    save({ on: placed(pins.on, p, pin?.id), off: pins.off.filter((o) => o !== p) })
    setChosen(undefined)
  }

  const canShare = made !== undefined && navigator.canShare?.({ files: [made.file] }) === true
  async function share() {
    try {
      await navigator.share({ files: [made!.file] })
      count('picture-shared')
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError(t("Sharing didn't work here. Save the picture instead."))
    }
  }
  const hidden = new Map([...pins.off, ...pins.on].reverse().flatMap((p) => { const by = hiddenBy(p, look.hidden); return by ? [[by, p] as const] : [] })) // one for each goal
  const waiting = [...rest, ...pins.off.filter((p) => allowed(p, look))]
  const hide = (id: string) => change({ hidden: [...look.hidden, id] })
  const device = thisScreen()?.kind
  const sizeNote = look.shape === device ? 'Exactly as large as the screen you are on, for your wallpaper.'
    : look.shape === 'phone' ? 'Fits most phones. Open Dimmer on your phone to make it exactly as large as that screen.'
    : look.shape === 'laptop' ? 'Fits most laptops. Open Dimmer on your laptop to make it exactly as large as that screen.' : undefined
  const part = (n: number, of: number) => `${(n / of) * 100}%`
  return (
    <section className="share" data-chosen={pin !== undefined}>
      <div className="making">
      <div className="stack">
        <h1>{t('Your board as a picture')}</h1>
        <p>{t('Tap something on the picture to move or resize it. Your board changes with it.')}</p>
        <div className="row" role="group" aria-label={t('Shape')}>
          {(Object.keys(NAMES) as Shape[]).filter((shape) => shape !== 'tablet' || device === 'tablet' || look.shape === shape).map((shape) => <button key={shape} className="word" aria-pressed={look.shape === shape} onClick={() => change({ shape, more: 0 })}>{t(NAMES[shape])}</button>)}
        </div>
        {sizeNote && <p className="soft">{t(sizeNote)}</p>}
        {look.shape !== 'board' && (
          <div className="row">
            <button className="word" disabled={frame.columns <= SHAPES[look.shape].least} onClick={() => change({ more: look.more - 1 })}>{t('Bigger photos')}</button>
            <button className="word" disabled={frame.columns >= SHAPES[look.shape].most} onClick={() => change({ more: look.more + 1 })}>{t('More photos')}</button>
          </div>
        )}
        <button className="tick" role="checkbox" aria-checked={look.year} onClick={() => change({ year: !look.year })}><i>{look.year && <Check />}</i>{t('Show the year')}</button>
        <button className="tick" role="checkbox" aria-checked={look.progress} onClick={() => change({ progress: !look.progress })}><i>{look.progress && <Check />}</i>{t('Show progress and next steps')}</button>
        {(saveError || error) && <p role="alert">{saveError || error}</p>}
        <div className="row">
          {canShare && <button className="primary" disabled={!ready} onClick={() => void share()}>{t('Share picture')}</button>}
          <button className={canShare ? 'secondary' : 'primary'} disabled={!ready} onClick={() => saveFile(made!.file, made!.file.name)}>{t('Save picture')}</button>
          {unsaved && <button className="secondary" onClick={retry}>{t('Try again')}</button>}
        </div>
      </div>
      <div className="poster" aria-busy={!ready && !error} style={{ aspectRatio: `${width} / ${height}`, width: look.shape === 'board' ? 'min(100%, var(--most))' : `min(100%, var(--most), max(100dvh - 290px, 400px) * ${width / height})` }}>
        {made && <img src={made.url} alt={t('Your board as a picture')} />}
        <ul aria-label={t('On the picture')}>
          {tiles.map((tile) => (
            <li key={tile.pin.id} {...(checking ? {} : drag(tile.pin.id))} style={{ left: part(tile.x, width), top: part(tile.y, height), width: part(tile.width, width), height: part(tile.height, height) }}>
              <button disabled={checking} aria-pressed={tile.pin.id === chosen} aria-label={titleOf(tile.pin)} onClick={() => tap(tile.pin.id)} />
            </li>
          ))}
        </ul>
      </div>
      </div>
      {hidden.size > 0 && (
        <section className="stack spare">
          <h2>{t('Hidden from the picture')}</h2>
          <p>{t('Still on your board. Tap one to show it again.')}</p>
          <ul className="tiles">
            {[...hidden].map(([by, p]) => { const name = 'goal' in p && p.goal?.id === by ? p.goal.title : titleOf(p); return <li key={by}><button onClick={() => change({ hidden: look.hidden.filter((id) => id !== by) })} aria-label={t('Show again: {name}', { name })}>{'src' in p && <img src={p.src} alt="" loading="lazy" />}<b>{name}</b></button></li> })}
          </ul>
        </section>
      )}
      {waiting.length > 0 && (
        <section className="stack spare">
          <h2>{t('Not on the picture')}</h2>
          <p>{pin ? t('Tap one to put it in the place you chose.') : t('Tap one to put it at the top.')}</p>
          <ul className="tiles">
            {waiting.map((p) => <li key={p.id}><button disabled={checking} onClick={() => putOn(p)} aria-label={t('Put on the picture: {name}', { name: titleOf(p) })}>{'src' in p && <img src={p.src} alt="" loading="lazy" />}{p.kind !== 'photo' && <b>{titleOf(p)}</b>}</button></li>)}
          </ul>
        </section>
      )}
      {pin && (
        <div className="tools" role="group" aria-label={t('Change the picture')}>
          <p aria-live="polite">{t('Tap another to trade places.')}</p>
          <div className="row">
            <button className="secondary" disabled={pin.height <= LEAST_HEIGHT} onClick={() => size(-HEIGHT_STEP)}>{t('Shorter')}</button>
            <button className="secondary" disabled={pin.height >= MOST_HEIGHT} onClick={() => size(HEIGHT_STEP)}>{t('Taller')}</button>
            <button className="secondary" onClick={() => hide(pin.id)}>{t('Hide')}</button>
            {'goal' in pin && pin.goal && <button className="secondary" onClick={() => hide(pin.goal!.id)}>{t('Hide all of this goal')}</button>}
            <button className="primary" onClick={() => setChosen(undefined)}>{t('Done')}</button>
          </div>
        </div>
      )}
    </section>
  )
}
