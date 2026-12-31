import { locale } from './words'

// Months are written like the API does: "2027-01".

const pad = (n: number) => String(n).padStart(2, '0')

export const monthOf = (day: Date) => `${day.getFullYear()}-${pad(day.getMonth() + 1)}`
export const dateOf = (day: Date) => `${monthOf(day)}-${pad(day.getDate())}`

function firstDay(month: string): Date {
  const [year, number] = month.split('-').map(Number)
  return new Date(year!, number! - 1, 1)
}

/** Every day of the month, and how many places to leave empty in a week that starts on Monday. */
export function daysOf(month: string): { days: Date[]; empty: number } {
  const first = firstDay(month)
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const days = Array.from({ length: count }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i + 1))
  return { days, empty: (first.getDay() + 6) % 7 }
}

export const monthName = (month: string) => firstDay(month).toLocaleDateString(locale(), { month: 'long', year: 'numeric' })
export const dayName = (day: Date) => day.toLocaleDateString(locale(), { day: 'numeric', month: 'long' })
/** The name of a day of the week, 1 = Monday. 4 January 2027 is a Monday. */
export const weekday = (day: number, weekday: 'long' | 'short' = 'long') => new Date(2027, 0, 3 + day).toLocaleDateString(locale(), { weekday })
