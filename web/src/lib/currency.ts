import { language } from './words'

/** Money to choose from. Any other one can still be typed as the unit of a goal. */
export const CURRENCIES = ['IDR', 'USD', 'EUR', 'GBP', 'SGD', 'MYR', 'AUD', 'JPY', 'INR'] as const
export type Currency = (typeof CURRENCIES)[number]
export const isCurrency = (unit: string | undefined): unit is Currency => (CURRENCIES as readonly (string | undefined)[]).includes(unit)

/** What people often put aside in a month: round amounts in their own money, not an exchange rate. */
const WESTERN = [50, 100, 250, 500]
export const MONTHLY: Record<Currency, number[]> = {
  IDR: [250_000, 500_000, 1_000_000, 2_000_000], USD: WESTERN, EUR: WESTERN, GBP: WESTERN, SGD: WESTERN, AUD: WESTERN,
  MYR: [100, 250, 500, 1_000], JPY: [5_000, 10_000, 25_000, 50_000], INR: [1_000, 2_500, 5_000, 10_000],
}
export const GIVE = (c: Currency) => (c === 'IDR' ? [50_000, 100_000, 250_000, 500_000] : MONTHLY[c].map((n) => n / 10))
export const OWE = (c: Currency) => (c === 'IDR' ? [1_000_000, 5_000_000, 10_000_000, 25_000_000] : MONTHLY[c].map((n) => n * 10))

/** An amount Dimmer suggests, in other money: the same number of months of saving. */
export const inMoney = (amount: number, from: Currency, to: Currency) => (from === to ? amount : Math.round((amount / MONTHLY[from][1]!) * MONTHLY[to][1]!))

const PLACES: [RegExp, Currency][] = [
  [/^Asia\/(Jakarta|Pontianak|Makassar|Ujung_Pandang|Jayapura)$/, 'IDR'], [/^(Asia\/)?Singapore$/, 'SGD'], [/^Asia\/(Kuala_Lumpur|Kuching)$/, 'MYR'],
  [/^(Asia\/Tokyo|Japan)$/, 'JPY'], [/^Asia\/(Kolkata|Calcutta)$/, 'INR'], [/^Australia\//, 'AUD'], [/^Europe\/(London|Belfast)$/, 'GBP'],
  [/^Europe\/(Amsterdam|Athens|Berlin|Bratislava|Brussels|Dublin|Helsinki|Lisbon|Ljubljana|Luxembourg|Madrid|Malta|Paris|Riga|Rome|Tallinn|Vienna|Vilnius|Zagreb)$/, 'EUR'],
]
/** The money of the place the phone is set to. The time zone says that better than the language of the browser. */
export const moneyOf = (zone: string, indonesian: boolean): Currency => PLACES.find(([place]) => place.test(zone))?.[1] ?? (indonesian ? 'IDR' : 'USD')

const KEY = 'dimmer-currency'
let chosen: Currency | undefined

/** The money someone chose last on this phone, or else that of the place they are in. */
export function currency(): Currency {
  if (chosen) return chosen
  try {
    const kept = localStorage.getItem(KEY) ?? undefined
    if (isCurrency(kept)) return kept
  } catch {
    // Not remembered, so the place decides.
  }
  return moneyOf(Intl.DateTimeFormat().resolvedOptions().timeZone, language() === 'id')
}

export function setCurrency(next: Currency): void {
  chosen = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // It counts until the app is closed.
  }
}
