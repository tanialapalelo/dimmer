import { stepCount, type Goal, type Level } from './api'
import { dateOf } from './month'
import { isCount, unitOf } from './counts'
import { CURRENCIES, isCurrency } from './currency'
import { locale, t } from './words'

const DAY = 86_400_000
const day = (date: string) => new Date(`${date}T00:00:00`)
const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY)
const plus = (from: Date, days: number) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + days)

export const number = (n: number) => n.toLocaleString(locale(), { maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : 1 })
/** For a field to change it in; readNumber understands it again. */
export const written = (n: number | null) => n?.toLocaleString(locale(), { maximumFractionDigits: 2 }) ?? ''

/** Reads "5.000.000", "5,000,000", "67.5" and "67,5"; undefined for anything else. */
export function readNumber(text: string): number | undefined {
  const t = text.replace(/\s/g, '')
  if (/^-?[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(t)) return Number(t.replaceAll('.', '').replace(',', '.'))
  if (/^-?[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(t)) return Number(t.replaceAll(',', ''))
  return /^-?\d+([.,]\d+)?$/.test(t) ? Number(t.replace(',', '.')) : undefined
}

const CENTS = CURRENCIES.filter((c) => c !== 'IDR' && c !== 'JPY') as string[]
/** Money keeps its cents, when there are any. */
const exact = (n: number) => n.toLocaleString(locale(), { minimumFractionDigits: Number.isInteger(Math.round(n * 100) / 100) ? 0 : 2, maximumFractionDigits: 2 })
export const amount = (n: number, unit: string) => (unit ? `${CENTS.includes(unit) ? exact(n) : number(n)} ${unitOf(n, unit)}` : number(n))
/** "3 of 12 books", and money in full on both sides. */
export const outOf = (now: number, target: number, unit: string) => t('{now} of {target}', { now: amount(now, isCount(unit) ? '' : unit), target: amount(target, unit) })
/** Without the year when it is this one. */
export const shortDate = (date: string) => day(date).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: day(date).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
export const longDate = (date: string) => day(date).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' })

/** The steps of a goal that can be ticked. */
export const stepsIn = (goal: Goal) => goal.pieces.filter((p) => !p.heading)

/** 0 to 1 of the way there, or undefined for a goal without an end. */
export function progressOf(goal: Goal): number | undefined {
  if (goal.target !== null && goal.start !== null) return ((goal.value ?? goal.start) - goal.start) / (goal.target - goal.start)
  const all = goal.kind === 'project' ? stepsIn(goal) : []
  return all.length ? all.filter((p) => p.done).length / all.length : undefined
}

export interface Rung { label: 'The goal' | 'This quarter' | 'This month' | 'This week'; date: string; value: number }

/** A number split into what to reach by the end of the quarter, the month and the week, from where it stands now. */
export function rungs(goal: Goal, now = new Date()): Rung[] {
  if (goal.target === null || goal.deadline === null) return []
  const today = day(dateOf(now))
  const end = day(goal.deadline)
  const left = daysBetween(today, end)
  if (left <= 0) return []
  const value = goal.value ?? goal.start ?? 0
  const target = goal.target
  const quarter = Math.floor(now.getMonth() / 3) * 3 + 3
  const ends: [Rung['label'], Date][] = [
    ['This quarter', new Date(now.getFullYear(), quarter, 0)],
    ['This month', new Date(now.getFullYear(), now.getMonth() + 1, 0)],
    ['This week', plus(today, 6 - ((today.getDay() + 6) % 7))],
  ]
  // Nobody saves exactly 992,898, so big numbers are round ones.
  const step = Math.abs(target) >= 1000 ? 10 ** (Math.floor(Math.log10(Math.abs(target))) - 2) : isCurrency(goal.unit) ? 1 : 0
  const round = (n: number) => (step ? Math.round(n / step) * step : n)
  const result: Rung[] = [{ label: 'The goal', date: goal.deadline, value: target }]
  let last = left
  for (const [label, to] of ends) {
    const days = daysBetween(today, to)
    // Today's own end adds nothing, and neither does one that comes with or after the one above it.
    if (days <= 0 || days >= last) continue
    result.push({ label, date: dateOf(to), value: round(value + ((target - value) * days) / left) })
    last = days
  }
  return result
}

/** Everything is done, but the person hasn't said that the goal is reached. */
export const looksReached = (goal: Goal) => !goal.reached && (progressOf(goal) ?? 0) >= 1

const nice = (n: number) => {
  if (n < 10) return Math.max(1, Math.round(n))
  const step = 10 ** Math.floor(Math.log10(n)) / 2
  return Math.round(n / step) * step
}
/** An amount to add today: like the last time, or what an even pace asks for. A low day asks for half of it. */
export function suggested(goal: Goal, level: Level, now = new Date()): number | undefined {
  if (goal.target === null || goal.start === null) return undefined
  const left = Math.abs(goal.target - (goal.value ?? goal.start))
  const weeks = goal.deadline ? Math.max(1, daysBetween(day(dateOf(now)), day(goal.deadline)) / 7) : 26
  const usual = goal.lastAmount ?? nice(left / weeks / Math.max(1, goal.perWeek))
  const today = level === 'medium' ? usual : nice(usual * (level === 'low' ? 0.5 : 1.5))
  return left > 0 ? Math.min(today, left) : usual
}

/** The year on the board: from December on, the next one. */
export const boardYear = (now = new Date()) => now.getFullYear() + (now.getMonth() === 11 ? 1 : 0)

/** How much of the way is done, 0 to 100. */
export const percentOf = (goal: Goal) => goal.reached ? 100 : Math.round(Math.min(1, Math.max(0, progressOf(goal) ?? 0)) * 100)
/** How far along the goal is, in words. */
export const wayOf = (goal: Goal) =>
  goal.reached ? t('Reached on {date}', { date: shortDate(goal.reached) })
    : progressOf(goal) === undefined ? t('{steps} so far', { steps: stepCount(goal.steps) })
    : goal.target !== null ? outOf(goal.value ?? goal.start ?? 0, goal.target, goal.unit)
    : t('{done} of {steps} done', { done: stepsIn(goal).filter((p) => p.done).length, steps: stepCount(stepsIn(goal).length) })

/** The goal after an amount was added to it, for yesterday or today, as the server will answer. */
export function withAmount(goal: Goal, value: number, yesterday?: string): Goal {
  const towards = (goal.target ?? 0) < (goal.start ?? 0) ? -value : value // a debt gets smaller
  const next: Goal = { ...goal, value: (goal.value ?? goal.start ?? 0) + towards, lastAmount: value }
  if (yesterday) return { ...next, yesterday: { step: goal.yesterday?.step ?? '', done: true } }
  return { ...next, doneToday: true, doneLevel: goal.doneLevel || 'medium', added: goal.added + value, steps: goal.steps + (goal.doneToday ? 0 : 1) }
}
