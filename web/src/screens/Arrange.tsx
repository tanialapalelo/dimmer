import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { api, messageOf, type Arranged, type Goal, type Me } from '../lib/api'
import { useDrag } from '../lib/drag'
import { sayingOf } from '../lib/ideas'
import { move } from '../lib/motion'
import { shrinkPhoto } from '../lib/photo'
import { renameInLook } from '../lib/saved'
import { HEIGHT_STEP, LEAST_HEIGHT, MOST_HEIGHT, arrangedPins, pinsFor, resized, titleOf, toSaved, trade, wordsId, type Pin } from '../lib/pins'
import { fromServer, t } from '../lib/words'
import { Columns } from './Columns'

const MOST_LINES = 12

type Pins = { on: Pin[]; off: Pin[] }

/** What can change here. */
export interface Shown { me: Me; goals: Goal[]; board: Arranged }

interface Props {
  goals: Goal[]
  me: Me
  board: Arranged
  mixed: Pin[] // how Dimmer has it now, to start from
  writing: boolean // starts with a new sentence
  onChange: (change: (old: Shown) => Partial<Shown>) => void
  onDone: () => void
}

/** The words on a pin that can be changed here. */
const wordsOf = (pin?: Pin) => (pin?.kind === 'words' ? fromServer(pin.text) : pin?.kind === 'say' && pin.goal ? sayingOf(pin.goal) : '')

/** The board, to move things around. Every change is saved at once. */
export function Arrange({ goals, me, board, mixed, writing: startWriting, onChange, onDone }: Props) {
  const full = me.boardLines.length >= MOST_LINES
  const [pins, setPins] = useState<Pins>(() => (board.pins ? arrangedPins(board.pins, goals, me.boardLines, board.photos) : { on: mixed, off: [] }))
  const [chosen, setChosen] = useState<string>()
  const [writing, setWriting] = useState(startWriting && !full) // a new sentence, or the words of the chosen pin
  const [asking, setAsking] = useState<'photo' | 'reset'>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [unsaved, setUnsaved] = useState(false) // the last arrangement didn't reach the server
  const now = useRef(pins) // the newest one, also for work that started before it
  const queue = useRef(Promise.resolve(true))
  const files = useRef<HTMLInputElement>(null)
  const pin = pins.on.find((p) => p.id === chosen)

  useEffect(() => {
    if (!chosen) return
    const leave = (e: KeyboardEvent) => { if (e.key === 'Escape') { setChosen(undefined); setAsking(undefined); setWriting(false) } }
    window.addEventListener('keydown', leave)
    return () => window.removeEventListener('keydown', leave)
  }, [chosen])

  /** One at a time and in order; what is older than the newest doesn't have to be sent. */
  function send(next: Pins) {
    const saved = toSaved(next.on, next.off)
    queue.current = queue.current.then(async (before) => {
      if (now.current !== next) return before
      try {
        await api.arrange(saved)
        setUnsaved(false)
        setError('')
        return true
      } catch (e) {
        setUnsaved(true)
        setError(messageOf(e))
        return false
      }
    })
    onChange((old) => ({ board: { ...old.board, pins: saved } }))
  }
  function save(next: Pins) {
    now.current = next
    move(() => setPins(next))
    send(next)
  }
  const choose = (id?: string) => { setChosen(id); setAsking(undefined); setWriting(false) }
  const place = (a: string, b: string) => { save({ ...now.current, on: trade(now.current.on, a, b) }); choose() }
  const tap = (id: string) => (chosen && chosen !== id && !writing ? place(chosen, id) : choose(chosen === id ? undefined : id))
  const size = (by: number) => save({ ...now.current, on: resized(now.current.on, chosen!, by) })
  const drag = useDrag(choose, place)
  const without = (id: string): Pins => ({ on: now.current.on.filter((p) => p.id !== id), off: now.current.off.filter((p) => p.id !== id) })
  const takeOff = (p: Pin) => { const rest = without(p.id); save({ ...rest, off: [...rest.off, p] }); choose() }
  const putBack = (p: Pin) => { const rest = without(p.id); save({ ...rest, on: [p, ...rest.on] }); choose(p.id); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const addFirst = (ids: string[], lines: string[], photos: string[]) => {
    const added = pinsFor(goals, lines, 1, photos).filter((p) => ids.includes(p.id) || (p.kind === 'words' && !me.boardLines.includes(p.text)))
    save({ ...now.current, on: [...added, ...now.current.on] })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function run(work: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
    }
  }

  const addPhotos = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = [...(event.target.files ?? [])]
    event.target.value = '' // so the same photo can be picked again
    if (picked.length === 0) return
    void run(async () => {
      const added: string[] = []
      let unreadable = false
      try {
        for (const file of picked) {
          const small = await shrinkPhoto(file).catch(() => undefined)
          if (!small) { unreadable = true; continue }
          const id = crypto.randomUUID()
          await api.addBoardPhoto(id, small)
          added.push(id)
        }
      } finally {
        // Also after a problem halfway: what was saved is on the board.
        if (added.length > 0) {
          onChange((old) => ({ board: { ...old.board, photos: [...old.board.photos, ...added] } }))
          addFirst(added.map((id) => `own-${id}`), [], added)
        }
      }
      if (unreadable) setError(t("That photo couldn't be opened. Try a JPEG or PNG."))
    })
  }
  const saveLines = async (lines: string[]) => {
    await api.setPreferences(me.remindAt, lines)
    onChange((old) => ({ me: { ...old.me, boardLines: lines } }))
  }
  /** The same pin in the same place, with other words. */
  async function rewrite(old: Pin, line: string) {
    let next: Pin
    if (old.kind === 'words') {
      await saveLines(me.boardLines.map((l) => (l === old.text ? line : l)))
      next = { ...old, id: wordsId(line), text: line }
      renameInLook(old.id, next.id)
    } else {
      const newest = goals.find((g) => g.id === old.goal!.id) ?? old.goal! // it may have been changed on another phone meanwhile
      const goal = { ...newest, line }
      await api.updateGoal(goal.id, goal) // its answer has no pieces in it
      onChange((shown) => ({ goals: shown.goals.map((g) => (g.id === goal.id ? { ...g, line } : g)) }))
      next = { ...old, goal } as Pin
    }
    save({ ...now.current, on: now.current.on.map((p) => (p.id === old.id ? next : p)) })
    choose()
  }
  function write(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const line = String(new FormData(event.currentTarget).get('line')).trim()
    if (!line || line === wordsOf(pin) || (pin?.kind !== 'say' && me.boardLines.includes(line))) return setWriting(false)
    void run(async () => {
      if (pin) return rewrite(pin, line)
      const lines = [...me.boardLines, line]
      await saveLines(lines)
      addFirst([], lines, [])
      setWriting(false)
    })
  }
  const remove = (p: Pin) => run(async () => {
    if (p.kind === 'words') await saveLines(me.boardLines.filter((line) => line !== p.text))
    else {
      const id = p.id.slice('own-'.length)
      await api.deleteBoardPhoto(id)
      onChange((old) => ({ board: { ...old.board, photos: old.board.photos.filter((o) => o !== id) } }))
    }
    save(without(p.id))
    choose()
  })
  const reset = () => run(async () => {
    await queue.current
    await api.arrange(null)
    onChange((old) => ({ board: { ...old.board, pins: null } }))
    onDone()
  })
  const done = () => run(async () => { if (await queue.current) onDone() })

  return (
    <section className="board arranging" data-kept="true" aria-label={t('Arrange your board')}>
      <Columns goals={goals} pins={pins.on} more={(p) => drag(p.id)}>
        {(p, face) => <button aria-pressed={p.id === chosen} aria-label={titleOf(p)} onClick={() => tap(p.id)}>{face}</button>}
      </Columns>

      <div className="rest">
        {pins.off.length > 0 && (
          <section className="stack">
            <h2>{t('Not on your board')}</h2>
            <ul className="tiles" aria-label={t('Not on your board')}>
              {pins.off.map((p) => <li key={p.id}><button onClick={() => putBack(p)} aria-label={t('Put back: {name}', { name: titleOf(p) })}>{'src' in p && <img src={p.src} alt="" loading="lazy" />}<b>{'src' in p && p.kind === 'photo' ? t('Put back') : titleOf(p)}</b></button></li>)}
            </ul>
          </section>
        )}
        {asking === 'reset' ? (
          <div className="notice stack">
            <p>{t('Dimmer mixes your board again every day, and forgets the order and sizes you made. Your photos and sentences stay.')}</p>
            <button className="primary" disabled={busy} onClick={() => void reset()}>{t('Yes, mix it every day')}</button>
            <button className="secondary" onClick={() => setAsking(undefined)}>{t('Cancel')}</button>
          </div>
        ) : board.pins && <button className="secondary" onClick={() => { choose(); setAsking('reset') }}>{t('Let Dimmer arrange it')}</button>}
      </div>

      <div className="tools" role="group" aria-label={t('Change your board')}>
        {error && <p role="alert">{error}</p>}
        <p aria-live="polite">{busy ? t('Saving…') : pin ? writing ? t('Change these words') : t('Tap another to trade places.') : writing ? t('These words get a card of their own. To change words on a photo, tap the photo.') : full ? t('You have {n} cards with words, the most that fits. Tap one to change it.', { n: MOST_LINES }) : t('Tap one to change or move it.')}</p>
        {writing ? (
          <form className="row" onSubmit={write}>
            <input className="text" name="line" maxLength={60} autoFocus defaultValue={wordsOf(pin)} aria-label={t('Your words')} placeholder={t('I finish what I start.')} />
            <button className="primary" disabled={busy}>{pin ? t('Save') : t('Add')}</button>
            <button type="button" className="secondary" onClick={() => setWriting(false)}>{t('Cancel')}</button>
          </form>
        ) : pin && asking === 'photo' ? (
          <div className="row">
            <button className="primary" disabled={busy} onClick={() => void remove(pin)}>{t('Delete this photo for good')}</button>
            <button className="secondary" onClick={() => setAsking(undefined)}>{t('Cancel')}</button>
          </div>
        ) : pin ? (
          <div className="row">
            {wordsOf(pin) && <button className="secondary" onClick={() => setWriting(true)}>{t('Change words')}</button>}
            <button className="secondary" disabled={pin.height <= LEAST_HEIGHT} onClick={() => size(-HEIGHT_STEP)}>{t('Shorter')}</button>
            <button className="secondary" disabled={pin.height >= MOST_HEIGHT} onClick={() => size(HEIGHT_STEP)}>{t('Taller')}</button>
            <button className="secondary" onClick={() => takeOff(pin)}>{t('Take off')}</button>
            {pin.kind === 'words' && <button className="secondary" disabled={busy} onClick={() => void remove(pin)}>{t('Delete')}</button>}
            {pin.id.startsWith('own-') && <button className="secondary" onClick={() => setAsking('photo')}>{t('Delete')}</button>}
          </div>
        ) : (
          <div className="row">
            <button className="secondary" disabled={busy} onClick={() => files.current?.click()}>{t('Add photos')}</button>
            <button className="secondary" disabled={busy || full} onClick={() => setWriting(true)}>{t('Add words')}</button>
            {unsaved && <button className="secondary" onClick={() => send(now.current)}>{t('Try again')}</button>}
            <button className="primary" disabled={busy} onClick={() => void done()}>{t('Done')}</button>
          </div>
        )}
        <input ref={files} type="file" accept="image/*" multiple hidden aria-label={t('Your photos')} onChange={addPhotos} />
      </div>
    </section>
  )
}
