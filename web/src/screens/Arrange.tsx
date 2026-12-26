import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { api, messageOf, type Arranged, type Goal, type Me } from '../lib/api'
import { sayingOf } from '../lib/ideas'
import { move } from '../lib/motion'
import { shrinkPhoto } from '../lib/photo'
import { arrangedPins, pinsFor, toSaved, trade, type Pin } from '../lib/pins'
import { fromServer, t } from '../lib/words'
import { Columns } from './Columns'

const [LEAST, MOST, STEP] = [0.7, 2.1, 0.2] // heights, as a part of the width
const MOST_LINES = 12

type Pins = { on: Pin[]; off: Pin[] }

interface Props {
  goals: Goal[]
  me: Me
  board: Arranged
  mixed: Pin[] // how Dimmer has it now, to start from
  onChange: (change: (old: { me: Me; board: Arranged }) => { me?: Me; board?: Arranged }) => void
  onDone: () => void
}

function nameOf(pin: Pin): string {
  if (pin.kind === 'words') return fromServer(pin.text)
  if (pin.kind === 'way') return t('{goal}, progress', { goal: pin.goal.title })
  if (!pin.goal) return pin.id.startsWith('own-') ? t('A photo of yours') : t('A picture')
  return pin.kind === 'say' ? sayingOf(pin.goal) : t('{goal}, picture', { goal: pin.goal.title })
}

/** The board, to move things around. Every change is saved at once. */
export function Arrange({ goals, me, board, mixed, onChange, onDone }: Props) {
  const [pins, setPins] = useState<Pins>(() => (board.pins ? arrangedPins(board.pins, goals, me.boardLines, board.photos) : { on: mixed, off: [] }))
  const [chosen, setChosen] = useState<string>()
  const [writing, setWriting] = useState(false)
  const [asking, setAsking] = useState<'photo' | 'reset'>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [unsaved, setUnsaved] = useState(false) // the last arrangement didn't reach the server
  const now = useRef(pins) // the newest one, also for work that started before it
  const queue = useRef(Promise.resolve(true))
  const files = useRef<HTMLInputElement>(null)
  const dragged = useRef<string>(undefined)
  const pin = pins.on.find((p) => p.id === chosen)

  useEffect(() => {
    if (!chosen) return
    const leave = (e: KeyboardEvent) => { if (e.key === 'Escape') { setChosen(undefined); setAsking(undefined) } }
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
  const tap = (id: string) => (chosen && chosen !== id ? place(chosen, id) : choose(chosen === id ? undefined : id))
  const size = (by: number) => save({ ...now.current, on: now.current.on.map((p) => (p.id === chosen ? { ...p, height: Math.min(MOST, Math.max(LEAST, Math.round((p.height + by) * 100) / 100)) } : p)) })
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
  function addLine(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const line = String(new FormData(event.currentTarget).get('line')).trim()
    if (!line || me.boardLines.includes(line)) return setWriting(false)
    void run(async () => {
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
      <Columns goals={goals} pins={pins.on} more={(p) => ({
        draggable: true,
        onDragStart: (e) => { dragged.current = p.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); setChosen(p.id) },
        onDragOver: (e) => { if (dragged.current) e.preventDefault() },
        onDrop: (e) => { e.preventDefault(); const from = dragged.current; dragged.current = undefined; if (from && from !== p.id) place(from, p.id) },
        onDragEnd: () => { if (dragged.current) choose(); dragged.current = undefined }, // dropped nowhere
      })}>
        {(p, face) => <button aria-pressed={p.id === chosen} aria-label={nameOf(p)} onClick={() => tap(p.id)}>{face}</button>}
      </Columns>

      <div className="rest">
        {pins.off.length > 0 && (
          <section className="stack">
            <h2>{t('Not on your board')}</h2>
            <ul className="tiles" aria-label={t('Not on your board')}>
              {pins.off.map((p) => <li key={p.id}><button onClick={() => putBack(p)} aria-label={t('Put back: {name}', { name: nameOf(p) })}>{'src' in p && <img src={p.src} alt="" loading="lazy" />}<b>{'src' in p && p.kind === 'photo' ? t('Put back') : nameOf(p)}</b></button></li>)}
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
        <p aria-live="polite">{busy ? t('Saving…') : pin ? t('Tap another to trade places.') : t('Tap one to change or move it.')}</p>
        {writing ? (
          <form className="row" onSubmit={addLine}>
            <input className="text" name="line" maxLength={60} autoFocus aria-label={t('Your sentence')} placeholder={t('I finish what I start.')} />
            <button className="primary" disabled={busy}>{t('Add')}</button>
            <button type="button" className="secondary" onClick={() => setWriting(false)}>{t('Cancel')}</button>
          </form>
        ) : pin && asking === 'photo' ? (
          <div className="row">
            <button className="primary" disabled={busy} onClick={() => void remove(pin)}>{t('Delete this photo for good')}</button>
            <button className="secondary" onClick={() => setAsking(undefined)}>{t('Cancel')}</button>
          </div>
        ) : pin ? (
          <div className="row">
            <button className="secondary" disabled={pin.height <= LEAST} onClick={() => size(-STEP)}>{t('Shorter')}</button>
            <button className="secondary" disabled={pin.height >= MOST} onClick={() => size(STEP)}>{t('Taller')}</button>
            <button className="secondary" onClick={() => takeOff(pin)}>{t('Take off')}</button>
            {pin.kind === 'words' && <button className="secondary" disabled={busy} onClick={() => void remove(pin)}>{t('Delete')}</button>}
            {pin.id.startsWith('own-') && <button className="secondary" onClick={() => setAsking('photo')}>{t('Delete')}</button>}
          </div>
        ) : (
          <div className="row">
            <button className="secondary" disabled={busy} onClick={() => files.current?.click()}>{t('Add photos')}</button>
            <button className="secondary" disabled={busy || me.boardLines.length >= MOST_LINES} onClick={() => setWriting(true)}>{t('Add a sentence')}</button>
            {unsaved && <button className="secondary" onClick={() => send(now.current)}>{t('Try again')}</button>}
            <button className="primary" disabled={busy} onClick={() => void done()}>{t('Done')}</button>
          </div>
        )}
        <input ref={files} type="file" accept="image/*" multiple hidden aria-label={t('Your photos')} onChange={addPhotos} />
      </div>
    </section>
  )
}
