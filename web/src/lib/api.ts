import { tickOf } from './units'
import { count } from './count'
import { fromServer, t, type Language } from './words'

export type Level = 'low' | 'medium' | 'full'

/** Something for every week, something with steps to finish, or a number to reach. */
export type Kind = 'habit' | 'project' | 'number'

export interface GoalInput {
  kind: Kind
  title: string
  why: string // may be empty
  line: string // the sentence on the board; may be empty
  stepLow: string // the three sizes are only needed for a habit
  stepMedium: string
  stepFull: string
  perWeek: number // 0 is a goal that rests: on the board, without days
  days: number[] // the days of the week someone chose, 1 = Monday; empty lets Dimmer choose
  deadline: string | null // "2027-12-31"
  start: number | null // where a goal with a number began
  target: number | null
  unit: string
  topic: string // chosen by AI; empty lets the words in the name decide
}

/** A step of a goal, or a heading above the steps that follow it. */
export interface Piece {
  id: string
  title: string
  heading: boolean
  done: boolean
  doneOn: string | null // "2027-03-14"
  due: string | null
  own: boolean // the person chose the date, or that there is none
}

export interface PieceInput {
  id?: string // empty for a new one
  title: string
  heading?: boolean
  due?: string | null // only counts with own; Dimmer chooses the others
  own?: boolean
}

export interface Goal extends GoalInput {
  id: string
  steps: number
  doneToday: boolean
  doneLevel: Level | '' // empty before that
  doneStep: string // what was done; on a low day of a goal with steps, the step it was about
  added: number // what was added to its number today
  lastAmount: number | null // the latest amount that was added
  photoVersion: number // 0 without a photo
  started: string // the day the goal was made
  value: number | null // the latest number
  checkedIn: string | null // the day of the latest check-in
  pieces: Piece[]
  next: Piece | null // the step to work on, for a goal with steps
  week: { date: string; done: boolean; step?: string }[] // finished and planned days, this week only
  usual: number[] // the days of the week it usually gets, 1 = Monday
  yesterday: { done: boolean; step: string } | null // set when yesterday had a step for it
  reached: string | null // the day the person said it is reached; it gets no days from then on
  note: string // what was written about today, empty without one
}

/** Something to do once, added by hand. */
export interface Todo {
  id: string
  title: string
  goalId: string | null
  done: boolean
}

export interface Me {
  timezone: string
  pushKey: string
  remindAt: string // "19:30"
  boardLines: string[]
  ai: boolean // whether AI can plan a goal here
  language: Language
  breakUntil: string // the last day of a break, empty without one
  asksPace?: boolean // the first week is over, and nobody said yet if the plan fits
  calendar: boolean // whether a calendar link is on
}

/** What AI suggests for a goal. Nothing is saved yet. */
export interface Plan {
  topic: string
  line: string
  stepLow: string
  stepMedium: string
  stepFull: string
  hasNumber: boolean
  start: number
  target: number
  unit: string
  pieces: PieceInput[]
}

/** One thing on a board that someone arranged themselves. */
export interface SavedPin {
  id: string
  height: number // as a part of its width
  photo?: string // the name of a ready-made photo
  text?: string // words on a photo
  off?: boolean // taken off the board, and can be put back
}

export interface Arranged {
  pins: SavedPin[] | null // null when Dimmer arranges the board
  photos: string[] // IDs of their own photos, oldest first
}

export type Period = 'week' | 'month' | 'quarter' | 'year'

export interface GoalReview {
  goalId: string
  verdict: 'reached' | 'closer' | 'going' | 'still' | 'onplan' | 'further' | 'unknown'
  before: number | null // 0 to 1 of the way
  after: number | null
  expected: number | null // where an even pace would be
  pace: 'ahead' | 'on' | 'behind' | ''
  value: number | null
  change: number | null
  done: number
  planned: number
}

export interface Review {
  from: string
  to: string
  earlier: boolean
  later: boolean
  goals: GoalReview[]
  advice: { goalId: string; otherId: string } | null
  notes: { goalId: string; date: string; note: string }[] // newest first
}

export type CheckIn = { goalId: string; value: number } | { goalId: string; feeling: -1 | 0 | 1 }

/** Weeks in a row in which at least half of the plan was done. */
export interface Streak {
  weeks: number
  kept: boolean // this week
  toGo: number // steps that still keep this week
  past: ('kept' | 'quiet' | 'off')[] // up to seven weeks before this one, oldest first; off is a week with days off
}

/** One month or year of finished steps. */
export interface History {
  steps: { goalId: string; date: string; did?: string[]; added?: number }[] // date like "2027-01-05", with the steps of a project or what was added to a number
  earlier: boolean // whether there are steps before it
}

/** An error whose message can be shown as it is. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly field?: string) {
    super(message)
  }
}

/** Everything that is saved, as a zip file. */
export async function exportAll(): Promise<Blob> {
  let response: Response
  try {
    response = await fetch('/api/export')
    if (response.ok) return await response.blob()
  } catch {
    throw new ApiError(t("Couldn't save or load. Check your connection and try again."), 0)
  }
  const { message } = await response.json().catch(() => ({}))
  throw new ApiError(message ? fromServer(message) : t('Something went wrong. Try again.'), response.status)
}

async function call<T = void>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined || body instanceof Blob ? {} : { 'Content-Type': 'application/json' },
      // Loading may be tried again freely. Saving may not, so it is never cut off.
      signal: method === 'GET' ? AbortSignal.timeout?.(10_000) : undefined,
      body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(t("Couldn't save or load. Check your connection and try again."), 0)
  }
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new ApiError(data.message ? fromServer(data.message) : t('Something went wrong. Try again.'), response.status, data.field)
  return data as T
}

/** Counts something once the server has saved it. */
const counted = (tell: () => void) => <T>(saved: T): T => { tell(); return saved }

export const api = {
  me: () => call<Me>('GET', '/api/me'),
  join: (timezone: string, language: string) => call<{ restore: string }>('POST', '/api/join', { timezone, language }).then(counted(() => count('board-started'))),
  restore: (restore: string) => call('POST', '/api/restore', { restore }).then(counted(() => count('board-restored'))),
  newRestoreLink: () => call<{ restore: string }>('POST', '/api/restore-link'),
  signOutOthers: () => call<{ restore: string }>('POST', '/api/sign-out-others'),
  setTimezone: (timezone: string) => call('PUT', '/api/timezone', { timezone }),
  goals: () => call<Goal[]>('GET', '/api/goals'),
  createGoal: (input: GoalInput & { key: string }) => call<Goal>('POST', '/api/goals', input).then(counted(() => count('goal-added', { kind: input.kind }))),
  updateGoal: (id: string, input: GoalInput) => call<Goal>('PUT', `/api/goals/${id}`, input),
  deleteGoal: (id: string) => call('DELETE', `/api/goals/${id}`),
  reorder: (ids: string[]) => call('PUT', '/api/goals/order', { ids }),
  setPhoto: (id: string, photo: Blob) => call('PUT', `/api/goals/${id}/photo`, photo),
  /** day is only given for yesterday. */
  markDone: (id: string, level: Level, pieceId?: string, day?: string) => call('POST', `/api/goals/${id}/done`, { level, pieceId, day }).then(counted(() => count('step-done', { energy: level }))),
  /** day is the day it is about, today or yesterday. An empty note takes it away. */
  setNote: (id: string, day: string, note: string) => call('PUT', `/api/goals/${id}/note`, { day, note }),
  newCalendarLink: () => call<{ calendar: string }>('POST', '/api/calendar-link').then(counted(() => count('calendar-link-made'))),
  endCalendarLink: () => call('DELETE', '/api/calendar-link'),
  notToday: (id: string) => call('POST', `/api/goals/${id}/not-today`).then(counted(() => count('step-put-off'))),
  setPieces: (id: string, pieces: PieceInput[]) => call('PUT', `/api/goals/${id}/pieces`, { pieces }),
  /** Puts today's step on another day. */
  move: (id: string, to: string) => call('POST', `/api/goals/${id}/move`, { to }).then(counted(() => count('step-put-off'))),
  /** key is the same for every try to add this amount. day is only given for yesterday. */
  addAmount: (id: string, key: string, amount: number, day?: string) => call('POST', `/api/goals/${id}/amounts`, { id: key, amount, day }).then(counted(() => count('amount-added'))),
  /** Without own, Dimmer chooses the date. */
  dateStep: (id: string, date: string | null, own: boolean) => call('PUT', `/api/pieces/${id}/date`, { date, own }),
  tickPiece: (id: string, done: boolean) => call(done ? 'POST' : 'DELETE', `/api/pieces/${id}/done`),
  plan: (goal: { title: string; deadline: string; perWeek: number }) => call<Plan>('POST', '/api/plan', goal),
  todos: () => call<Todo[]>('GET', '/api/todos'),
  addTodo: (todo: Omit<Todo, 'done'>) => call('POST', '/api/todos', todo).then(counted(() => count('todo-added'))),
  tickTodo: (id: string, done: boolean) => call(done ? 'POST' : 'DELETE', `/api/todos/${id}/done`),
  deleteTodo: (id: string) => call('DELETE', `/api/todos/${id}`),
  checkIn: (items: CheckIn[], day?: string) => call('POST', '/api/checkins', { items, day }),
  review: (period: Period, at: string) => call<Review>('GET', `/api/review?period=${period}${at && `&at=${at}`}`),
  setPreferences: (remindAt: string, boardLines: string[]) => call('PUT', '/api/preferences', { remindAt, boardLines }),
  board: () => call<Arranged>('GET', '/api/board'),
  arrange: (pins: SavedPin[] | null) => call('PUT', '/api/board', { pins }),
  addBoardPhoto: (id: string, photo: Blob) => call('PUT', `/api/board/photos/${id}`, photo),
  deleteBoardPhoto: (id: string) => call('DELETE', `/api/board/photos/${id}`),
  undoDone: (id: string, day?: string) => call('DELETE', `/api/goals/${id}/done${day ? `?day=${day}` : ''}`),
  setReached: (id: string, reached: boolean) => call(reached ? 'POST' : 'DELETE', `/api/goals/${id}/reached`),
  setPace: (pace: 'less' | 'right' | 'more') => call('PUT', '/api/pace', { pace }),
  startBreak: (until: string) => call('PUT', '/api/break', { until }),
  endBreak: () => call('DELETE', '/api/break'),
  streak: () => call<Streak>('GET', '/api/streak'),
  history: (month: string) => call<History>('GET', `/api/steps?month=${month}`),
  subscribe: (subscription: PushSubscriptionJSON) => call('POST', '/api/push-subscriptions', subscription),
  unsubscribe: (endpoint: string) => call('DELETE', '/api/push-subscriptions', { endpoint }),
  setLanguage: (language: Language) => call('PUT', '/api/language', { language }),
  signOut: () => call('POST', '/api/sign-out'),
  deleteAccount: () => call('DELETE', '/api/me').then(counted(() => count('board-deleted'))),
  testPush: () => call('POST', '/api/push-test'),
}

export const photoUrl = (goal: Goal) => `/api/goals/${goal.id}/photo?v=${goal.photoVersion}`
export const boardPhotoUrl = (id: string) => `/api/board/photos/${id}`
/** What to do today, like in the notification. */
export function stepFor(goal: Goal, level: Level): string {
  if (goal.kind === 'project' && goal.next) return stepOf(goal.next.title, level)
  if (goal.kind === 'number') {
    const tick = tickOf(goal)
    if (tick === 'day') return t('One more day')
    if (tick === 'step') return { low: goal.stepLow, medium: '', full: goal.stepFull }[level] || goal.stepMedium
    return goal.stepMedium || t('Add an amount')
  }
  if (goal.kind === 'project' && !goal.stepMedium) return goal.title
  return { low: goal.stepLow, medium: goal.stepMedium, full: goal.stepFull }[level]
}
/** On a low day it is enough to start on a step. */
export const stepOf = (step: string, level: Level | '') => (level === 'low' ? t('10 minutes on: {step}', { step }) : step)
/** What was done today, in the same words. */
export const doneStepOf = (goal: Goal) => (goal.kind === 'project' && goal.doneStep !== goal.stepLow ? stepOf(goal.doneStep, goal.doneLevel) : goal.doneStep)
/** What a day with much energy adds, so it always asks for more than a normal day. */
export function extraFor(goal: Goal, level: Level): string {
  if (level !== 'full' || goal.kind === 'number') return ''
  if (goal.kind === 'project') return goal.pieces.find((p) => !p.heading && !p.done && p.id !== goal.next?.id)?.title ?? t('a little more than usual')
  return goal.stepFull === goal.stepMedium ? t('a little more than usual') : ''
}
export const stepCount = (n: number) => (n === 1 ? t('1 step') : t('{n} steps', { n }))
export const dayCount = (n: number) => (n === 1 ? t('1 day') : t('{n} days', { n }))
export const timesAWeek = (n: number) => (n === 0 ? t('Let it rest') : n === 1 ? t('once a week') : t('{n} times a week', { n }))
export const messageOf = (error: unknown) => (error instanceof ApiError ? error.message : t('Something went wrong. Try again.'))
