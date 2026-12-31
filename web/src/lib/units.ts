import type { Goal } from './api'
import { isCurrency } from './currency'
import { t } from './words'

const ONE: Record<string, string> = { books: 'book', times: 'time', friends: 'friend', places: 'place', days: 'day', pages: 'page', hours: 'hour' }
/** The unit after an amount: "1 book" and "2 books". */
export const unitOf = (n: number, unit: string) => (n === 1 ? ONE[unit] ?? unit : unit)
/** Things are counted; money is an amount. */
export const isCount = (unit: string) => unit !== '' && !isCurrency(unit) && !/^[A-Z]{3}$/.test(unit) // also other money, like CHF
const areDays = (unit: string) => ['day', 'days', 'hari'].includes(unit.toLowerCase())
export const howMany = (unit: string) => (isCount(unit) ? t('How many {unit}?', { unit }) : t('How much?'))

/**
 * How a goal with a number is ticked. "step": there is something to do on a
 * day, like reading, and the number goes up now and then. "day": each day is
 * one. Otherwise an amount is filled in.
 */
export function tickOf(goal: Pick<Goal, 'kind' | 'unit' | 'stepMedium'>): 'step' | 'day' | undefined {
  if (goal.kind !== 'number' || !isCount(goal.unit)) return undefined
  return areDays(goal.unit) ? 'day' : goal.stepMedium ? 'step' : undefined
}
export const hasSteps = (unit: string) => isCount(unit) && !areDays(unit)
