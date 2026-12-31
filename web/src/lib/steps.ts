import type { Goal, Piece, PieceInput } from './api'
import { dateOf } from './month'
import { MAX_A_DAY, spreadDates } from './spread'

/** A step while someone is writing it, so it may be empty. */
export interface Step {
  key: string // tells them apart on the screen
  id?: string // saved before
  title: string
  heading: boolean
  done: boolean
  due: string | null
  own: boolean // the person chose the date, or that there is none
}

let last = 0
const blank = (): Step => ({ key: `new-${++last}`, title: '', heading: false, done: false, due: null, own: false })

/** New steps with these words. */
export const stepsOf = (titles: string[]): Step[] => (titles.length ? titles : ['']).map((title) => ({ ...blank(), title }))
export const stepsFrom = (pieces: Piece[]): Step[] => pieces.map(({ id, title, heading, done, due, own }) => ({ key: id, id, title, heading, done, due, own }))

/** Reads steps from text with one on each line, with or without a number or a dash before it. */
export const readSteps = (text: string): string[] => text.split('\n').map((l) => l.replace(/^\s*(?:[-*•]+|\d{1,2}[.)])\s*/, '').trim().slice(0, 120)).filter(Boolean)

/** What to save. Steps without words are left out. */
export const inputOf = (steps: Step[]): PieceInput[] =>
  steps.filter((s) => s.title.trim()).map((s) => ({ ...(s.id && { id: s.id }), title: s.title.trim(), ...(s.heading && { heading: true }), ...(s.own && { due: s.due, own: true }) }))

/** New steps behind the ones that are finished already, so their work is never lost. */
export function keepFinished(old: Step[], plan: Step[]): Step[] {
  const done = old.filter((s) => s.done)
  return [...done, ...plan.filter((s) => !done.some((d) => d.title === s.title))]
}

/** The other goals, as far as they take days for their steps. */
export type Others = Pick<Goal, 'kind' | 'reached' | 'perWeek' | 'pieces'>[]
interface About { goal?: Goal; deadline: string | null; others: Others; breakUntil: string }

/** The steps with the dates that Dimmer will choose for them. */
export function withDates(steps: Step[], { goal, deadline, others, breakUntil }: About): Step[] {
  const today = dateOf(new Date())
  const taken = new Map<string, number>()
  for (const o of others) {
    if (o.kind !== 'project' || o.reached || o.perWeek === 0) continue
    for (const p of o.pieces) if (p.due && !p.done && !p.own && !p.heading) taken.set(p.due, (taken.get(p.due) ?? 0) + 1)
  }
  const open = steps.filter((s) => !s.heading && !s.done)
  const dates = spreadDates(open, {
    start: goal?.started ?? today, today, deadline,
    lastDone: goal?.pieces.map((p) => p.doneOn).filter((d) => d !== null).sort().at(-1) ?? null,
    full: (date) => date <= breakUntil || (taken.get(date) ?? 0) >= MAX_A_DAY,
  })
  const dated = new Map(open.map((s, i) => [s, dates[i]!]))
  return steps.map((s) => (dated.has(s) ? { ...s, due: dated.get(s)! } : s))
}
