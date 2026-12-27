import { useRef, useState } from 'react'
import { api, messageOf, type Arranged, type Goal, type Me } from './api'
import { arrangedPins, toSaved, type Pin } from './pins'

export type Pins = { on: Pin[]; off: Pin[] }
/** What can change while arranging. */
export interface Shown { me: Me; goals: Goal[]; board: Arranged }
export type Change = (change: (old: Shown) => Partial<Shown>) => void

interface Options extends Shown {
  mixed: Pin[] // how Dimmer has it now, to start from
  onChange: Change
  onError: (message: string) => void
  show?: (update: () => void) => void // moves the pins on screen
}

/** The one arrangement of a board, for the board and for the picture of it. Every change is saved at once. */
export function useArrangement({ goals, me, board, mixed, onChange, onError, show = (update) => update() }: Options) {
  const [pins, setPins] = useState<Pins>(() => (board.pins ? arrangedPins(board.pins, goals, me.boardLines, board.photos) : { on: mixed, off: [] }))
  const [unsaved, setUnsaved] = useState(false) // the last arrangement didn't reach the server
  const now = useRef(pins) // the newest one, also for work that started before it
  const queue = useRef(Promise.resolve(true))

  /** One at a time and in order; what is older than the newest doesn't have to be sent. */
  function send(next: Pins) {
    const saved = toSaved(next.on, next.off)
    queue.current = queue.current.then(async (before) => {
      if (now.current !== next) return before
      try {
        await api.arrange(saved)
        setUnsaved(false)
        onError('')
        return true
      } catch (e) {
        setUnsaved(true)
        onError(messageOf(e))
        return false
      }
    })
    onChange((old) => ({ board: { ...old.board, pins: saved } }))
  }
  function save(next: Pins) {
    now.current = next
    show(() => setPins(next))
    send(next)
  }
  return { pins, now, queue, unsaved, save, retry: () => send(now.current) }
}
