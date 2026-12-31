import { dateOf } from './month'

// The dates of new steps, shown before a goal is saved. The server chooses the
// real ones in the same way (internal/goals/dates.go), and both are tested with
// internal/goals/testdata/spread.json.

export const MAX_A_DAY = 3

const DAY = 86_400_000
const count = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY
const written = (day: number) => new Date(day * DAY).toISOString().slice(0, 10)

interface Around {
  start: string // the day the goal was made
  today: string
  lastDone: string | null // when the latest step was finished
  deadline: string | null
  full: (date: string) => boolean // days without room
}

/** A date for every step that has none of the person's own, evenly until the deadline. */
export function spreadDates(steps: { due: string | null; own: boolean }[], around: Around): (string | null)[] {
  const today = count(around.today)
  const first = Math.max(count(around.start), today)
  const deadline = around.deadline === null ? undefined : count(around.deadline)
  const result: (string | null)[] = steps.map((s) => (s.own ? s.due : null))
  const added = new Map<number, number>()
  const full = (day: number) => around.full(written(day)) || (added.get(day) ?? 0) >= MAX_A_DAY
  let from = around.lastDone === null ? undefined : count(around.lastDone)
  let least = today
  for (let i = 0; i < steps.length;) {
    const { own, due } = steps[i]!
    if (own) {
      if (due !== null) {
        from = count(due)
        least = Math.max(least, from)
      }
      i++
      continue
    }
    const run: number[] = [] // the steps until the next date someone chose
    let end: number | undefined
    for (; i < steps.length; i++) {
      const step = steps[i]!
      if (!step.own) run.push(i)
      else if (step.due !== null) {
        end = count(step.due)
        break
      }
    }
    evenly(run.length, from, first, today, end, deadline).forEach((even, k) => {
      const day = roomNear(even, least, end ?? deadline, full)
      added.set(day, (added.get(day) ?? 0) + 1)
      least = Math.max(least, day)
      result[run[k]!] = written(day)
    })
  }
  return result
}

/** n days between two dates. An end that someone chose for the next step is not used itself; a deadline is. */
function evenly(n: number, from: number | undefined, first: number, today: number, end: number | undefined, deadline: number | undefined): number[] {
  const last = end ?? deadline
  let gaps = end === undefined ? n : n + 1
  let base = from ?? first
  if (from !== undefined) {
    if (last === undefined || last < Math.max(base, today)) base = Math.max(base, today)
    else if (base + part(last - base, 1, gaps) < today) [from, base] = [undefined, today] // that day passed, so start again from today
  }
  let skip = 1 // with from, the first one comes a gap after it
  if (from === undefined) {
    skip = 0
    if (n > 1 || end !== undefined) gaps--
    if (n === 1 && end === undefined && last !== undefined && last >= base) skip = 1 // a single step comes at the end
  }
  return Array.from({ length: n }, (_, i) =>
    last === undefined || (end === undefined && last < base) ? base + 7 * (i + skip)
      : last < base ? Math.max(last, today)
      : base + part(last - base, i + skip, gaps))
}

const part = (total: number, n: number, of: number) => Math.floor((2 * total * n + of) / (2 * of))

/** The nearest day that isn't full: later first, and only past the limit when there is no room before it. */
function roomNear(wanted: number, least: number, limit: number | undefined, full: (day: number) => boolean): number {
  const day = Math.max(wanted, least)
  for (const last of [limit, undefined]) {
    for (let away = 0; away < 120; away++) {
      for (const by of [away, -away]) {
        const d = day + by
        if (d >= least && (by <= 0 || last === undefined || d <= last) && !full(d)) return d
      }
    }
  }
  return day
}

/** The n days of the week Dimmer would choose, 1 = Monday, next to goals that have theirs already. */
export function usualDays(n: number, others: number[][]): number[] {
  const busy = Array.from({ length: 7 }, (_, d) => others.filter((days) => days.includes(d + 1)).length)
  let best: number[] = []
  let least = Infinity
  for (let first = 0; first < 7; first++) {
    const days = Array.from({ length: n }, (_, k) => (first + Math.floor((k * 7) / n)) % 7)
    const load = days.reduce((sum, d) => sum + busy[d]! ** 2, 0) // two on one day are worse than one on two days
    if (load < least) [best, least] = [days, load]
  }
  const days = best.filter((d) => busy[d]! < MAX_A_DAY)
  while (days.length < n) {
    const other = busy.map((load, d) => ({ load, d })).filter(({ load, d }) => load < MAX_A_DAY && !days.includes(d)).sort((a, b) => a.load - b.load || a.d - b.d)[0]
    if (!other) break
    days.push(other.d)
  }
  return (days.length ? days : best).map((d) => d + 1).sort()
}

/** The day some days after one. */
export function daysAfter(day: Date, days: number): string {
  return dateOf(new Date(day.getFullYear(), day.getMonth(), day.getDate() + days))
}
