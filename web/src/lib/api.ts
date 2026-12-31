import { fromServer, t, type Language } from './words'

export type Level = 'low' | 'medium' | 'full'

export interface GoalInput {
  title: string
  why: string // may be empty
  line: string // the sentence on the board; may be empty
  stepLow: string
  stepMedium: string
  stepFull: string
  perWeek: number // 0 is a goal that rests: on the board, without days
  deadline: string | null // "2027-12-31"
  start: number | null // where a goal with a number began
  target: number | null
  unit: string
  topic: string // chosen by AI; empty lets the words in the name decide
}

export interface Piece {
  id: string
  title: string
  done: boolean
  pieces: Piece[]
}

export interface PieceInput {
  title: string
  pieces: string[]
}

export interface Goal extends GoalInput {
  id: string
  steps: number
  doneToday: boolean
  doneStep: string // what was done today, empty before that
  photoVersion: number // 0 without a photo
  started: string // the day the goal was made
  value: number | null // the latest number
  checkedIn: string | null // the day of the latest check-in
  pieces: Piece[]
  next: Piece | null // the piece to work on now
  week: { date: string; done: boolean }[] // finished and planned days, this week only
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
  verdict: 'reached' | 'closer' | 'going' | 'still' | 'further' | 'unknown'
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
  steps: { goalId: string; date: string }[] // date like "2027-01-05"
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

export const api = {
  me: () => call<Me>('GET', '/api/me'),
  join: (code: string, timezone: string, language: string) => call<{ restore: string }>('POST', '/api/join', { code, timezone, language }),
  restore: (restore: string) => call('POST', '/api/restore', { restore }),
  newRestoreLink: () => call<{ restore: string }>('POST', '/api/restore-link'),
  signOutOthers: () => call<{ restore: string }>('POST', '/api/sign-out-others'),
  setTimezone: (timezone: string) => call('PUT', '/api/timezone', { timezone }),
  goals: () => call<Goal[]>('GET', '/api/goals'),
  createGoal: (input: GoalInput & { key: string }) => call<Goal>('POST', '/api/goals', input),
  updateGoal: (id: string, input: GoalInput) => call<Goal>('PUT', `/api/goals/${id}`, input),
  deleteGoal: (id: string) => call('DELETE', `/api/goals/${id}`),
  reorder: (ids: string[]) => call('PUT', '/api/goals/order', { ids }),
  setPhoto: (id: string, photo: Blob) => call('PUT', `/api/goals/${id}/photo`, photo),
  /** day is only given for yesterday. */
  markDone: (id: string, level: Level, pieceId?: string, day?: string) => call('POST', `/api/goals/${id}/done`, { level, pieceId, day }),
  /** day is the day it is about, today or yesterday. An empty note takes it away. */
  setNote: (id: string, day: string, note: string) => call('PUT', `/api/goals/${id}/note`, { day, note }),
  newCalendarLink: () => call<{ calendar: string }>('POST', '/api/calendar-link'),
  endCalendarLink: () => call('DELETE', '/api/calendar-link'),
  notToday: (id: string) => call('POST', `/api/goals/${id}/not-today`),
  setPieces: (id: string, pieces: PieceInput[]) => call('PUT', `/api/goals/${id}/pieces`, { pieces }),
  tickPiece: (id: string, done: boolean) => call(done ? 'POST' : 'DELETE', `/api/pieces/${id}/done`),
  plan: (goal: { title: string; deadline: string; perWeek: number }) => call<Plan>('POST', '/api/plan', goal),
  todos: () => call<Todo[]>('GET', '/api/todos'),
  addTodo: (todo: Omit<Todo, 'done'>) => call('POST', '/api/todos', todo),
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
  startBreak: (until: string) => call('PUT', '/api/break', { until }),
  endBreak: () => call('DELETE', '/api/break'),
  streak: () => call<Streak>('GET', '/api/streak'),
  history: (month: string) => call<History>('GET', `/api/steps?month=${month}`),
  subscribe: (subscription: PushSubscriptionJSON) => call('POST', '/api/push-subscriptions', subscription),
  unsubscribe: (endpoint: string) => call('DELETE', '/api/push-subscriptions', { endpoint }),
  setLanguage: (language: Language) => call('PUT', '/api/language', { language }),
  signOut: () => call('POST', '/api/sign-out'),
  deleteAccount: () => call('DELETE', '/api/me'),
  testPush: () => call('POST', '/api/push-test'),
}

export const photoUrl = (goal: Goal) => `/api/goals/${goal.id}/photo?v=${goal.photoVersion}`
export const boardPhotoUrl = (id: string) => `/api/board/photos/${id}`
/** On a day with enough energy the next piece comes first, like in the notification. */
export const stepFor = (goal: Goal, level: Level) => (level !== 'low' && goal.next ? goal.next.title : { low: goal.stepLow, medium: goal.stepMedium, full: goal.stepFull }[level])
/** What a day with much energy adds, so it always asks for more than a normal day. */
export const extraFor = (goal: Goal, level: Level) =>
  level !== 'full' || (!goal.next && goal.stepFull !== goal.stepMedium) ? '' : goal.next && goal.stepFull !== goal.stepMedium ? goal.stepFull : t('a little more than usual')
export const stepCount = (n: number) => (n === 1 ? t('1 step') : t('{n} steps', { n }))
export const timesAWeek = (n: number) => (n === 0 ? t('Let it rest') : n === 1 ? t('once a week') : t('{n} times a week', { n }))
export const messageOf = (error: unknown) => (error instanceof ApiError ? error.message : t('Something went wrong. Try again.'))
