import { useEffect, useRef, useState } from 'react'
import { ApiError, api, messageOf, type Arranged, type Goal, type Me, type SavedPin } from './api'
import { arrangedPins, toSaved, type Pin } from './pins'

export type Pins = { on: Pin[]; off: Pin[] }
/** What can change while arranging. */
export interface Shown { me: Me; goals: Goal[]; board: Arranged }
export type Change = (change: (old: Shown) => Partial<Shown>) => void

// One line for the whole app, so what was sent from one screen never lands on top of a later change from another.
let queue = Promise.resolve(true)
let waiting: { pins: SavedPin[] | null } | undefined // the newest arrangement, until the server has it

function send(): Promise<boolean> {
  const mine = waiting
  const sent = queue.then(async () => {
    if (!mine || waiting !== mine) return true // sent before, or there is a newer one
    await api.arrange(mine.pins)
    if (waiting === mine) waiting = undefined
    return true
  })
  queue = sent.catch(() => false)
  return sent
}
function arrange(pins: SavedPin[] | null): Promise<boolean> {
  waiting = { pins }
  return send()
}
/** Lets Dimmer mix the board again. */
export const mixAgain = () => arrange(null)

/** Sends what is still waiting, so loading the board doesn't bring back an older one. */
export async function sendWaiting(): Promise<void> {
  if (!waiting) return
  const mine = waiting
  await send().catch((e) => {
    if (e instanceof ApiError && e.status >= 400 && e.status < 500 && waiting === mine) waiting = undefined // it will never be accepted
  })
}
/** After signing out, nothing may reach the next board. */
export const forgetWaiting = () => { waiting = undefined }

interface Options extends Shown {
  mixed: Pin[] // how Dimmer has it now, to start from
  onChange: Change
  onError: (change: (old: string) => string) => void
  show?: (update: () => void) => void // moves the pins on screen
}

/** The one arrangement of a board, for the board and for the picture of it. Every change is saved at once. */
export function useArrangement({ goals, me, board, mixed, onChange, onError, show = (update) => update() }: Options) {
  const build = (): Pins => (board.pins ? arrangedPins(board.pins, goals, me.boardLines, board.photos) : { on: mixed, off: [] })
  const [pins, setPins] = useState(build)
  const [unsaved, setUnsaved] = useState(false) // the last arrangement didn't reach the server
  const said = useRef('') // so only its own message is taken away again
  const now = useRef(pins) // the newest one, also for work that started before it
  const known = useRef(board.pins)

  // Another phone may have changed the board or a goal while this is open.
  useEffect(() => {
    const newest = new Map(goals.map((g) => [g.id, g]))
    const fresh = (pin: Pin) => ('goal' in pin && pin.goal ? { ...pin, goal: newest.get(pin.goal.id) ?? pin.goal } as Pin : pin)
    const other = board.pins !== known.current && !waiting
    known.current = board.pins
    now.current = other ? build() : { on: now.current.on.map(fresh), off: now.current.off.map(fresh) }
    setPins(now.current)
    if (other) setUnsaved(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the rest comes along with a new board
  }, [board.pins, goals])

  async function report(sent: Promise<boolean>) {
    try {
      await sent
      if (waiting) return // a later one is on its way
      setUnsaved(false)
      const mine = said.current
      onError((old) => (old === mine ? '' : old))
    } catch (e) {
      setUnsaved(true)
      const problem = messageOf(e)
      said.current = problem
      onError(() => problem)
    }
  }
  // What an earlier screen couldn't save is tried again here, so it is never stuck without a word.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only after the server has answered
    if (waiting) void report(send())
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when it opens
  }, [])
  function save(next: Pins) {
    now.current = next
    show(() => setPins(next))
    const saved = toSaved(next.on, next.off)
    known.current = saved
    void report(arrange(saved))
    onChange((old) => ({ board: { ...old.board, pins: saved } }))
  }
  /** Whether everything so far is saved. */
  const settled = async () => (await queue) && !waiting
  return { pins, now, settled, unsaved, save, retry: () => void report(send()) }
}
