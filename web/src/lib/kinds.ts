import type { Kind } from './api'
import { currency, isCurrency } from './currency'
import { ideaFor, known } from './ideas'
import { readNumber } from './progress'

/** What the name of a goal says about it already. */
export interface Guess {
  kind: Kind
  amount?: number
  unit?: string
  perWeek?: number // "3x seminggu"
}

const TIMES: Record<string, number> = { k: 1e3, rb: 1e3, ribu: 1e3, thousand: 1e3, jt: 1e6, juta: 1e6, m: 1e6, million: 1e6, mio: 1e6, miliar: 1e9, milyar: 1e9, billion: 1e9 }
const AMOUNT = /(rp\.?|idr|usd|sgd|eur|\$|€|£)?\s*(\d[\d.,]*)\s*(k|rb|ribu|thousand|jt|juta|m|million|mio|miliar|milyar|billion)?(?![\d\p{L}])\s*(\p{L}[\p{L}'’-]*)?/iu
const OFTEN = /(\d)\s*(?:x|×|times?|kali)(?![\p{L}])/iu
const EVERY = /\b(every|each|daily|weekly|regularly|routine|more often|setiap|tiap|rutin|harian|mingguan|lebih sering)\b/i
const FINISH = /\b(get|finish|build|start|launch|open|buy|pass|apply|move|plan|organi[sz]e|renew|bikin|buat|membuat|selesai\w*|menyelesaikan|mulai|daftar|beli|urus|mengurus|lulus|pindah|dapat\w*|renovasi)\b/i
/** After a number these say when, how far or how long, and not what to collect. */
const NOT_COUNTED = /^(k|km|am|pm|hours?|minutes?|mins?|jam|menit|days?|hari|weeks?|minggu|months?|bulan|years?|tahun|times?|kali|x|pagi|malam|a|per|in|by|before|after|di|dalam|sebelum|setelah)$/i

/** Guesses the kind of a goal from its name. The person sees it, and can choose another one. */
export function guess(title: string): Guess {
  const often = OFTEN.exec(title)
  if (often) return { kind: 'habit', perWeek: Math.min(7, Math.max(1, Number(often[1]))) }
  if (EVERY.test(title)) return { kind: 'habit' }
  const found = AMOUNT.exec(title)
  if (found) {
    const [, money, digits, times, word = ''] = found
    const amount = (readNumber(digits!.replace(/[.,]$/, '')) ?? 0) * (times ? TIMES[times.toLowerCase()]! : 1)
    const about = { ...ideaFor({ title }) }
    if (about.unit === 'IDR') about.unit = currency() // the money of this person
    // "10K" is how far when it is about running, and how much when it is about money.
    const distance = /^k$/i.test(times ?? '') && !isCurrency(about.unit) && !money
    const year = !times && !money && amount >= 1900 && amount < 2200
    const place = /\b(top|level|band|jam|at|before|sebelum|ielts|toefl|s)\s*$/i.test(title.slice(0, found.index))
    if (amount > 0 && !distance && !year && !place && (money || times || (word && !NOT_COUNTED.test(word)))) {
      const unit = money ? signed(money) : times ? (/^(rb|ribu|jt|juta|miliar|milyar)$/i.test(times) && currency() !== 'MYR' ? 'IDR' : about.unit ?? currency()) : word.toLowerCase()
      return { kind: 'number', amount, unit: unit.slice(0, 12) }
    }
  }
  if (known({ title })) return { kind: ideaFor({ title }).kind }
  return { kind: FINISH.test(title) ? 'project' : 'habit' }
}

const signed = (sign: string) => ({ '$': 'USD', '€': 'EUR', '£': 'GBP' })[sign] ?? (/^rp/i.test(sign) ? 'IDR' : sign.toUpperCase())
