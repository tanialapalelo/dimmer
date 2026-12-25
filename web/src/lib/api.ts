export type Level = 'low' | 'medium' | 'full'

export interface GoalInput {
  title: string
  why: string
  stepLow: string
  stepMedium: string
  stepFull: string
  days: number[] // 1 = Monday ... 7 = Sunday
  remindAt: string // "19:30"
}

export interface Goal extends GoalInput {
  id: string
  steps: number
  doneToday: boolean
  photoVersion: number // 0 without a photo
}

export interface Me {
  timezone: string
  pushKey: string
}

/** One month of finished steps. */
export interface History {
  steps: { goalId: string; date: string }[] // date like "2027-01-05"
  earlier: boolean // whether any month before this one has steps
}

/** How many goals, from the top, send reminders. */
export const ACTIVE = 3

/** An error whose message can be shown as it is. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly field?: string) {
    super(message)
  }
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
    throw new ApiError("Couldn't save or load. Check your connection and try again.", 0)
  }
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new ApiError(data.message ?? 'Something went wrong. Try again.', response.status, data.field)
  return data as T
}

export const api = {
  me: () => call<Me>('GET', '/api/me'),
  join: (code: string, timezone: string) => call<unknown>('POST', '/api/join', { code, timezone }),
  restore: (restore: string) => call('POST', '/api/restore', { restore }),
  newRestoreLink: () => call<{ restore: string }>('POST', '/api/restore-link'),
  signOutOthers: () => call<{ restore: string }>('POST', '/api/sign-out-others'),
  setTimezone: (timezone: string) => call('PUT', '/api/timezone', { timezone }),
  goals: () => call<Goal[]>('GET', '/api/goals'),
  createGoal: (input: GoalInput) => call<Goal>('POST', '/api/goals', input),
  updateGoal: (id: string, input: GoalInput) => call<Goal>('PUT', `/api/goals/${id}`, input),
  deleteGoal: (id: string) => call('DELETE', `/api/goals/${id}`),
  reorder: (ids: string[]) => call('PUT', '/api/goals/order', { ids }),
  setPhoto: (id: string, photo: Blob) => call('PUT', `/api/goals/${id}/photo`, photo),
  markDone: (id: string, level: Level) => call('POST', `/api/goals/${id}/done`, { level }),
  undoDone: (id: string) => call('DELETE', `/api/goals/${id}/done`),
  history: (month: string) => call<History>('GET', `/api/steps?month=${month}`),
  subscribe: (subscription: PushSubscriptionJSON) => call('POST', '/api/push-subscriptions', subscription),
  testPush: () => call('POST', '/api/push-test'),
}

export const photoUrl = (goal: Goal) => `/api/goals/${goal.id}/photo?v=${goal.photoVersion}`
export const stepFor = (goal: Goal, level: Level) => ({ low: goal.stepLow, medium: goal.stepMedium, full: goal.stepFull })[level]
export const stepCount = (n: number) => `${n} ${n === 1 ? 'step' : 'steps'}`
export const messageOf = (error: unknown) => (error instanceof ApiError ? error.message : 'Something went wrong. Try again.')
