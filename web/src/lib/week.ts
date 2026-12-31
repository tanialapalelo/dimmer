import { stepFor, type Goal, type Level } from './api'
import { tickOf } from './counts'
import { dateOf } from './month'
import { amount, shortDate, suggested } from './progress'
import { daysAfter } from './spread'
import { locale, t } from './words'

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

/** The day a goal gets its next step, if there is one. It may be after this week. */
function nextDay(goal: Goal, now: Date): string | undefined {
  const today = dateOf(now)
  if (markOf(goal, today, now) === 'planned') return today
  if (goal.kind === 'project') return goal.next?.due && goal.next.due >= today ? goal.next.due : undefined
  const planned = goal.week.filter((d) => !d.done && d.date > today).map((d) => d.date).sort()[0]
  if (planned) return planned
  const sunday = (7 - now.getDay()) % 7
  for (let away = sunday + 1; away <= sunday + 7; away++) if (goal.usual.includes(away - sunday)) return daysAfter(now, away)
}

/** What to do next for a goal and when, in one line; empty when nothing is left. */
export function nextLine(goal: Goal, now: Date, level: Level): string {
  if (goal.reached || goal.perWeek === 0 || (goal.kind === 'project' && !goal.next)) return ''
  const day = nextDay(goal, now)
  const today = day === dateOf(now)
  const of = today ? level : 'medium'
  const sum = goal.kind === 'number' && !tickOf(goal) ? suggested(goal, of, now) : undefined
  const step = sum ? t('Add {amount}', { amount: amount(sum, goal.unit) }) : stepFor(goal, of)
  if (!day) return t('Next: {step}', { step })
  if (today) return t('Today: {step}', { step })
  if (day === daysAfter(now, 1)) return t('Tomorrow: {step}', { step })
  const date = day <= daysAfter(now, 6) ? new Date(`${day}T00:00:00`).toLocaleDateString(locale(), { weekday: 'long' }) : shortDate(day)
  return t('{date}: {step}', { date, step })
}
