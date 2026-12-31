import type { Goal, GoalInput } from './api'
import { titleOf, wordsOf, type Choice } from './catalog'
import { GIVE, MONTHLY, OWE, currency, inMoney, isCurrency, type Currency } from './currency'
import { ideaFor } from './ideas'
import { dateOf } from './month'
import { amount, boardYear, readNumber, written } from './progress'
import { stepsOf, type Step } from './steps'
import { t, type Text } from './words'

/** A quick question about a goal. The rules here turn the answers into a plan; no AI is needed. */
export type Ask = 'often' | 'times' | 'days' | 'when' | 'exam' | 'start' | 'monthly' | 'extra' | 'give' | 'owe' | 'count'
export type Answers = Partial<Record<Ask, string>> & { currency?: Currency } // a value of an option, or a date

export const QUESTIONS: Record<Ask, Text> = {
  often: 'How often do you do it now?',
  times: 'How many times a week?',
  days: 'When does it fit best?',
  when: 'By when?',
  exam: 'When is it?',
  start: 'How far are you?',
  monthly: 'How much can go in each month?',
  extra: 'How much more each month?',
  give: 'How much each month?',
  owe: 'How much is left to pay?',
  count: 'How many?',
}

const SUMS: Partial<Record<Ask, (c: Currency) => number[]>> = { monthly: (c) => MONTHLY[c], extra: (c) => MONTHLY[c], give: GIVE, owe: OWE }
export const isMoney = (ask: Ask) => ask in SUMS
export const moneyFor = (answers: Answers): Currency => answers.currency ?? currency()

/** The same answers in other money: the second amount stays the second one. */
export function otherMoney(answers: Answers, next: Currency): Answers {
  const result: Answers = { ...answers, currency: next }
  for (const ask of Object.keys(SUMS) as Ask[]) {
    const at = SUMS[ask]!(moneyFor(answers)).indexOf(Number(answers[ask]))
    if (at >= 0) result[ask] = String(SUMS[ask]!(next)[at])
  }
  return result
}

const words = (list: [string, Text][]) => list.map(([value, label]) => ({ value, label: t(label) }))
const sums = (list: number[], unit: string) => list.map((n) => ({ value: String(n), label: amount(n, unit) }))

/** The buttons under a question. */
export function optionsOf(ask: Ask, choice: Choice, money = currency()): { value: string; label: string }[] {
  switch (ask) {
    case 'often': return words([['never', 'Never'], ['sometimes', 'Sometimes'], ['often', 'Often']])
    case 'times': return ['2', '3', '4', '5'].map((n) => ({ value: n, label: n }))
    case 'days': return words([['week', 'On weekdays'], ['weekend', 'At the weekend'], ['any', 'Any day']])
    case 'when': return [...words([['3', 'In 3 months'], ['6', 'In 6 months']]), { value: 'year', label: t('By the end of {year}', { year: boardYear() }) }]
    case 'exam': return words([['3', 'In 3 months'], ['6', 'In 6 months'], ['unknown', "I don't know yet"]])
    case 'start': return words([['new', 'I still have to start'], ['begun', 'I just began'], ['half', 'I am halfway']])
    case 'monthly': case 'extra': case 'give': case 'owe': return sums(SUMS[ask]!(money), money)
    case 'count': return (choice.counts ?? []).map((n) => ({ value: String(n), label: String(n) }))
  }
}

/** Questions that can also be answered with a date. */
export const takesDate = (ask: Ask) => ask === 'when' || ask === 'exam'

/** A goal in the plan, before it is saved. Everything in it can be changed. */
export interface Draft {
  id: string // of the choice
  choice: Choice
  key: string // for the server, so a second try never makes it twice
  title: string
  ownTitle: boolean
  line: string
  low: string
  medium: string
  full: string
  perWeek: number
  days: number[] // empty lets Dimmer choose
  deadline: string | null
  target: string
  ownTarget?: boolean // typed
  unit: string
  steps: Step[]
}

const isDate = (answer: string | undefined) => /^\d{4}-\d\d-\d\d$/.test(answer ?? '')

function deadlineOf(answer: string | undefined, now: Date): string {
  if (answer && isDate(answer)) return answer
  const months = Number(answer)
  if (!months) return `${boardYear(now)}-12-31`
  // The 31st of a month without one is its last day.
  const last = new Date(now.getFullYear(), now.getMonth() + months + 1, 0).getDate()
  return dateOf(new Date(now.getFullYear(), now.getMonth() + months, Math.min(now.getDate(), last)))
}

/** How many paydays there still are until a date, and at least one. */
export function monthsUntil(deadline: string, now = new Date()): number {
  const [year, month, day] = deadline.split('-').map(Number) as [number, number, number]
  return Math.max(1, (year - now.getFullYear()) * 12 + month - 1 - now.getMonth() + (day >= now.getDate() ? 0 : -1))
}

const EVEN: Record<number, number[]> = { 2: [2, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5] }
/** Days in the part of the week that suits someone. Once a week goes where the least is planned. */
function daysIn(part: string | undefined, n: number, others: number[][]): number[] {
  if (part !== 'week' && part !== 'weekend') return []
  const all = part === 'week' ? [1, 2, 3, 4, 5] : [6, 7]
  const load = (d: number) => others.filter((days) => days.includes(d)).length
  if (n === 1) return [all.reduce((best, d) => (load(d) < load(best) ? d : best))]
  return part === 'weekend' ? all : EVEN[Math.min(5, n)]!
}

const first = (list: string | undefined, at = 0) => {
  const all = (list ?? '').split('|')
  return all[Math.min(at, all.length - 1)]!
}

/** Whether its name says how often it comes. Then that is a promise, and only the person changes it. */
const counted = (choice: Choice) => choice.asks.includes('times')

/** The plan for a goal, from what someone answered. Without any answer it is a good start as well. */
export function draftOf(choice: Choice, answers: Answers, others: number[][] = [], now = new Date()): Draft {
  const w = wordsOf(choice)
  const money = w.unit === 'IDR' ? moneyFor(answers) : undefined
  const draft: Draft = {
    id: choice.id, choice, key: crypto.randomUUID(), title: '', ownTitle: false, line: w.line,
    low: first(w.low), medium: first(w.medium), full: first(w.full),
    perWeek: choice.perWeek, days: [], deadline: null, target: '', unit: money ?? w.unit ?? '', steps: [],
  }
  if (choice.kind === 'habit') {
    const { often } = answers
    if (choice.perWeek === 7) {
      // It stays every day, so what changes is how much it is.
      if (often === 'never') Object.assign(draft, { low: first(w.low, 1), medium: first(w.low), full: first(w.medium) })
      if (often === 'often') Object.assign(draft, { low: first(w.medium), medium: first(w.full), full: first(w.full, 1) })
    } else {
      if (answers.times) draft.perWeek = Number(answers.times)
      if (often === 'never') draft.perWeek = Math.min(2, draft.perWeek)
      if (often === 'often') draft.perWeek = Math.min(6, draft.perWeek + 1)
      draft.days = daysIn(answers.days, draft.perWeek, others)
      // Someone who says four times gets four, also when only two of them fit at the weekend.
      if (counted(choice)) for (const d of [3, 1, 5]) if (draft.days.length && draft.days.length < draft.perWeek) draft.days = [...draft.days, d].sort()
      if (counted(choice)) draft.days = draft.days.slice(-draft.perWeek)
      if (draft.days.length) draft.perWeek = draft.days.length
    }
  } else {
    draft.deadline = deadlineOf(answers.when ?? answers.exam, now)
  }
  if (choice.kind === 'number') {
    const each = Number(answers.monthly ?? answers.extra ?? answers.give)
    const total = Number(answers.count ?? answers.owe)
    draft.target = written(each ? each * monthsUntil(draft.deadline!, now) : total || (money ? inMoney(choice.amount!, 'IDR', money) : choice.amount!))
  }
  if (choice.kind === 'project') {
    const all = w.steps!
    draft.steps = stepsOf(all.slice(answers.start === 'half' ? Math.floor(all.length / 2) : answers.start === 'begun' ? 1 : 0))
  }
  return named(draft)
}

/** Names with a number in them follow the plan, until someone writes their own. */
export const named = (d: Draft): Draft => (d.ownTitle ? d : { ...d, title: titleOf(d.choice, readNumber(d.target), d.perWeek) })

/** What a week can hold and still feel light: two things a day. */
const LIGHT = 14

/** With many goals the ones that come often get fewer days, one by one, unless their name says how many. Every day stays every day, and so do chosen days. */
export function lighten(drafts: Draft[], others: Goal[] = []): Draft[] {
  const result = [...drafts]
  const planned = others.reduce((sum, g) => sum + (g.reached || g.kind === 'project' ? 0 : g.perWeek), 0)
  for (;;) {
    const total = planned + result.reduce((sum, d) => sum + (d.choice.kind === 'project' ? 0 : d.perWeek), 0)
    const i = result.reduce((most, d, at) => (d.choice.kind !== 'project' && !counted(d.choice) && d.days.length === 0 && d.perWeek > 1 && d.perWeek < 7 && d.perWeek > (result[most]?.perWeek ?? 1) ? at : most), -1)
    if (total <= LIGHT || i < 0) return result
    result[i] = named({ ...result[i]!, perWeek: result[i]!.perWeek - 1 })
  }
}

export type Line = 'title' | 'line' | 'low' | 'medium' | 'full' | 'target'

/** Every suggestion for one line of the plan. */
function suggestions(d: Draft, line: Line): string[] {
  const w = wordsOf(d.choice)
  const idea = ideaFor({ title: '', topic: d.choice.topic })
  switch (line) {
    case 'title': return [titleOf(d.choice, readNumber(d.target), d.perWeek), idea.title, w.line]
    case 'line': return [w.line, idea.line, d.title.slice(0, 60)]
    case 'low': return [...w.low!.split('|'), idea.low]
    case 'medium': return [...w.medium!.split('|'), idea.medium]
    case 'full': return [...w.full!.split('|'), idea.full]
    case 'target': {
      const { counts } = d.choice
      const usual = isCurrency(d.unit) ? inMoney(d.choice.amount!, 'IDR', d.unit) : d.choice.amount!
      return (counts ?? (d.choice.id === 'quran' ? [30, 60, 15] : [1, 2, 0.5].map((n) => usual * n))).map((n) => written(n))
    }
  }
}

/** Another suggestion for a line: the one after what stands there now. */
export function another(d: Draft, line: Line): Draft {
  const all = [...new Set(suggestions(d, line))]
  const next = all[(all.indexOf(d[line]) + 1) % all.length]!
  return line === 'title' ? { ...d, title: next, ownTitle: true } : named({ ...d, [line]: next, ...(line === 'target' && { ownTarget: false }) })
}

/** Another way to do a step: a short start, with someone, and then as it was. */
export function anotherStep(title: string): string {
  const ways = [t('Take 15 minutes for: {step}', { step: '' }), t('Do it with someone: {step}', { step: '' })]
  const now = ways.findIndex((way) => title.startsWith(way))
  const own = now < 0 ? title : title.slice(ways[now]!.length)
  return `${ways[now + 1] ?? ''}${own}`.slice(0, 120)
}

/** The plan in other money. An amount Dimmer made moves to a round one there; what someone typed stays. */
export const inOther = (d: Draft, next: Currency): Draft => {
  const target = readNumber(d.target)
  return named({ ...d, unit: next, target: !d.ownTarget && target && isCurrency(d.unit) ? written(inMoney(target, d.unit, next)) : d.target })
}

/** What to save. */
export function inputFrom(d: Draft): GoalInput & { key: string } {
  const { kind, topic } = d.choice
  const steps = kind === 'habit' || (kind === 'number' && d.medium.trim() !== '')
  return {
    key: d.key, kind, topic, title: d.title.trim(), why: '', line: d.line.trim(), perWeek: d.perWeek, days: d.days, deadline: d.deadline,
    stepLow: steps ? d.low.trim() : '', stepMedium: steps ? d.medium.trim() : '', stepFull: steps ? d.full.trim() || d.medium.trim() : '',
    start: kind === 'number' ? 0 : null, target: kind === 'number' ? readNumber(d.target) ?? null : null, unit: kind === 'number' ? d.unit.trim() : '',
  }
}

/** What still has to be filled in before a goal can be saved. */
export function missing(d: Draft): [Text, Line | 'steps'] | undefined {
  if (!d.title.trim()) return ['Name your goal.', 'title']
  if (d.choice.kind === 'habit' && !d.medium.trim()) return ['Fill in what you do.', 'medium']
  if (d.choice.kind === 'habit' && !d.low.trim()) return ['Add a small step for low days.', 'low']
  if (d.choice.kind === 'number' && !readNumber(d.target)) return ['Fill in the number you want to reach.', 'target']
  if (d.choice.kind === 'project' && d.steps.every((s) => !s.title.trim())) return ['Add a step.', 'steps']
}
