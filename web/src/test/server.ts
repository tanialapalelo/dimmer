import { vi } from 'vitest'
import type { Goal, Piece } from '../lib/api'
import { dateOf } from '../lib/month'

type Reply = { status?: number; body?: unknown }
export type Call = { route: string; body: unknown }

/** Stands in for the API: routes are "METHOD /path"; every call is recorded. */
export function fakeServer(routes: Record<string, Reply | ((body: unknown) => Reply | Promise<Reply>)>): Call[] {
  const calls: Call[] = []
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    const route = `${init.method ?? 'GET'} ${path}`
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body
    calls.push({ route, body })
    const match = routes[route] ?? (route === 'GET /api/todos' ? { body: [] } : route === 'GET /api/board' ? { body: { pins: null, photos: [] } } : route === 'GET /api/streak' ? { body: { weeks: 0, kept: false, toGo: 2, past: [] } } : /^GET \/api\/steps\?month=\d{4}(-\d\d)?$/.test(route) ? { body: { steps: [], earlier: false } } : route.startsWith('GET /api/review') ? { body: { from: '2027-01-04', to: '2027-01-10', earlier: false, later: false, goals: [], advice: null, notes: [] } } : undefined)
    const reply = typeof match === 'function' ? await match(body) : match
    if (!reply) throw new TypeError(`no reply for ${route}`)
    const status = reply.status ?? (reply.body === undefined ? 204 : 200)
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status })
  })
  return calls
}

export function goal(id: string, title: string, more: Partial<Goal> = {}): Goal {
  return {
    kind: more.target !== undefined ? 'number' : more.pieces?.length ? 'project' : 'habit', days: [], usual: [1, 3, 5], doneLevel: '', added: 0, lastAmount: null,
    id, title, why: `why ${title}`, line: `${title} line`, stepLow: `${title} low`, stepMedium: `${title} medium`, stepFull: `${title} full`,
    perWeek: 3, deadline: null, start: null, target: null, unit: '', topic: '', steps: 0, doneToday: false, doneStep: '', photoVersion: 0,
    started: dateOf(new Date()), value: null, checkedIn: null, pieces: [], next: null, week: [{ date: dateOf(new Date()), done: false }], yesterday: null, reached: null, note: '', ...more,
  }
}

export const piece = (id: string, title: string, more: Partial<Piece> = {}): Piece => ({ id, title, heading: false, done: false, doneOn: null, due: null, own: false, ...more })
