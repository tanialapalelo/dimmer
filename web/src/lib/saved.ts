import type { Arranged, Goal, Me, Todo } from './api'
import { forgetWaiting } from './arrangement'
import { dropTimer } from './timer'
import type { Shape } from './poster'

// The board from the last visit, so the app opens at once and also without a
// connection. The server stays the only place that counts.
// Raise the number when Goal, Todo or Me changes, so an old shape is never read.
const KEY = 'dimmer-board-8'

export const today = () => new Date().toDateString()

interface Kept { me: Me; goals: Goal[]; todos: Todo[]; board: Arranged }

/** The same goals on a new day: nothing is done yet. */
export const nextDay = <T extends Kept>(kept: T): T => ({
  ...kept,
  goals: kept.goals.map((g) => ({ ...g, doneToday: false, doneLevel: '' as const, doneStep: '', added: 0, yesterday: null, note: '' })),
  todos: kept.todos.filter((t) => !t.done),
})

export function saveBoard({ me, goals, todos, board }: Kept): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ date: today(), me, goals, todos, board }))
  } catch {
    // Storage is full or turned off: the app works, only not offline.
  }
}

export function savedBoard(): Kept | null {
  try {
    const { date, ...saved } = JSON.parse(localStorage.getItem(KEY)!) as Omit<Kept, 'board'> & { date: string }
    const kept: Kept = { board: { pins: null, photos: [] }, ...saved } // a board saved before it could be arranged has none
    if (kept.goals.length === 0) return null
    return date === today() ? kept : nextDay(kept)
  } catch {
    return null
  }
}

const NEW_LINK = 'dimmer-new-link'

/** The restore link of a new board, until its owner says it is saved. It is gone when the tab closes. */
export function newLink(): string | undefined {
  try {
    return sessionStorage.getItem(NEW_LINK) ?? undefined
  } catch {
    return undefined
  }
}

export function keepNewLink(token?: string): void {
  try {
    if (token) sessionStorage.setItem(NEW_LINK, token)
    else sessionStorage.removeItem(NEW_LINK)
  } catch {
    // Then it is only on screen, and Settings can make another one.
  }
}

const UNSAVED = 'dimmer-link-unsaved'

/** Whether nobody said yet that the link of this board is saved. It holds no key, so it may outlive the app being closed. */
export function linkUnsaved(): boolean {
  try {
    return localStorage.getItem(UNSAVED) !== null
  } catch {
    return false
  }
}

export function setLinkUnsaved(on: boolean): void {
  try {
    if (on) localStorage.setItem(UNSAVED, '1')
    else localStorage.removeItem(UNSAVED)
  } catch {
    // Then the link only shows until the app is closed.
  }
}

// Tabs share one session, so another board or another link here makes the one they show wrong.
const tabs = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('dimmer-link')

/** Call after this phone got another board, or its board another link. */
export function linkChanged(): void {
  keepNewLink()
  setLinkUnsaved(false)
  tabs?.postMessage('changed')
}

export function onLinkChanged(listen: () => void): () => void {
  tabs?.addEventListener('message', listen)
  return () => tabs?.removeEventListener('message', listen)
}

export function forgetBoard(): void {
  forgetWaiting()
  keepNewLink()
  setLinkUnsaved(false)
  try {
    localStorage.removeItem(KEY)
    localStorage.removeItem(LOOK)
    localStorage.removeItem(NOT_YET)
    dropTimer()
    for (const old of ['dimmer-board-1', 'dimmer-board-2', 'dimmer-board-3', 'dimmer-board-4', 'dimmer-board-5', 'dimmer-board-6', 'dimmer-board-7', 'dimmer-picture-1', 'dimmer-low', 'dimmer-energy']) localStorage.removeItem(old)
  } catch {
    // Nothing could have been saved either.
  }
}

/** How someone likes the picture to share. It stays on this phone. What is where comes from the board. */
export interface Look {
  shape: Shape
  more: number // columns more or fewer than usual
  year: boolean
  progress: boolean // the cards with how far a goal is and what comes next
  hidden: string[] // left out of the picture, but still on the board: IDs of goals and pins
}
const LOOK = 'dimmer-picture-2'

export function savedLook(): Look {
  const plain: Look = { shape: 'board', more: 0, year: true, progress: true, hidden: [] }
  try {
    return { ...plain, ...(JSON.parse(localStorage.getItem(LOOK) ?? '{}') as Partial<Look>) }
  } catch {
    return plain
  }
}

export function saveLook(look: Look): void {
  try {
    localStorage.setItem(LOOK, JSON.stringify(look))
  } catch {
    // It counts until the page is closed.
  }
}

/** A sentence that is hidden stays hidden with other words. */
export function renameInLook(from: string, to: string): void {
  const look = savedLook()
  if (look.hidden.includes(from)) saveLook({ ...look, hidden: look.hidden.map((id) => (id === from ? to : id)) })
}

const NOT_YET = 'dimmer-not-yet'

/** A goal and where it ends. A new target or new steps ask again. */
export const finishOf = (goal: Goal) => `${goal.id}|${goal.target ?? ''}|${goal.pieces.length}`

/** Goals that are all done, but that someone goes on with. */
export function notYetGoals(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(NOT_YET) ?? '[]')
    return Array.isArray(kept) ? kept.filter((k) => typeof k === 'string') : []
  } catch {
    return []
  }
}

export function keepNotYet(finish: string): string[] {
  const next = [...notYetGoals(), finish].slice(-40)
  try {
    localStorage.setItem(NOT_YET, JSON.stringify(next))
  } catch {
    // It asks again next time.
  }
  return next
}
