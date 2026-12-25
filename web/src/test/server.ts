import { vi } from 'vitest'
import type { Goal } from '../lib/api'

type Reply = { status?: number; body?: unknown }
export type Call = { route: string; body: unknown }

/** Stands in for the API: routes are "METHOD /path"; every call is recorded. */
export function fakeServer(routes: Record<string, Reply | ((body: unknown) => Reply)>): Call[] {
  const calls: Call[] = []
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    const route = `${init.method ?? 'GET'} ${path}`
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body
    calls.push({ route, body })
    const match = routes[route]
    const reply = typeof match === 'function' ? match(body) : match
    if (!reply) throw new TypeError(`no reply for ${route}`)
    const status = reply.status ?? (reply.body === undefined ? 204 : 200)
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status })
  })
  return calls
}

export function goal(id: string, title: string, more: Partial<Goal> = {}): Goal {
  return {
    id, title, why: `why ${title}`, stepLow: `${title} low`, stepMedium: `${title} medium`, stepFull: `${title} full`,
    days: [1, 2, 3, 4, 5, 6, 7], remindAt: '19:30', steps: 0, doneToday: false, photoVersion: 0, ...more,
  }
}
