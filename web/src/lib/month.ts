// Months are written like the API does: "2027-01".

const pad = (n: number) => String(n).padStart(2, '0')

export const monthOf = (day: Date) => `${day.getFullYear()}-${pad(day.getMonth() + 1)}`
export const dateOf = (day: Date) => `${monthOf(day)}-${pad(day.getDate())}`

function firstDay(month: string): Date {
  const [year, number] = month.split('-').map(Number)
  return new Date(year!, number! - 1, 1)
}

export function addMonths(month: string, by: number): string {
  const first = firstDay(month)
  return monthOf(new Date(first.getFullYear(), first.getMonth() + by, 1))
}

/** Every day of the month, and how many places to leave empty in a week that starts on Monday. */
export function daysOf(month: string): { days: Date[]; empty: number } {
  const first = firstDay(month)
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const days = Array.from({ length: count }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i + 1))
  return { days, empty: (first.getDay() + 6) % 7 }
}

export const monthName = (month: string) => firstDay(month).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
export const dayName = (day: Date) => day.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
