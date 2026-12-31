import type { Goal } from './api'
import { dateOf } from './month'
import { daysAfter } from './spread'

/** The days in the table, "2027-01-04" to "2027-01-10". On Monday yesterday comes first, so it can still be ticked. */
export function weekDays(now: Date): string[] {
  const monday = -((now.getDay() + 6) % 7)
  return Array.from({ length: 7 }, (_, i) => daysAfter(now, monday + i)).concat(monday === 0 ? daysAfter(now, -1) : []).sort()
}

/** What a day holds for a goal. The server's week can be older than a tick of today. */
export function markOf(goal: Goal, date: string, now: Date): 'done' | 'planned' | 'none' {
  const planned = goal.week.find((d) => d.date === date)
  if (date === dateOf(now)) return goal.doneToday ? 'done' : planned ? 'planned' : 'none'
  if (planned?.done || (date === daysAfter(now, -1) && goal.yesterday?.done)) return 'done'
  return planned || (date === daysAfter(now, -1) && goal.yesterday) ? 'planned' : 'none'
}

/** How many steps of this week are done, and how many there are. */
export function countWeek(goals: Goal[], now: Date): { done: number; all: number } {
  const days = weekDays(now).slice(-7)
  const marks = goals.flatMap((g) => days.map((d) => markOf(g, d, now)))
  return { done: marks.filter((m) => m === 'done').length, all: marks.filter((m) => m !== 'none').length }
}
