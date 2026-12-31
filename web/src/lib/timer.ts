import { useEffect, useState } from 'react'
import type { Level } from './api'
import { dateOf } from './month'

/** A timer for one step. It counts to a moment, so it goes on while the app is closed. */
export interface Timer {
  goalId: string
  day: string // the day it was started, like "2027-01-05"
  title: string // the step, as it was when the timer started
  level: Level
  pieceId?: string
  minutes: number
  endsAt: number // in milliseconds
}

const KEY = 'dimmer-timer'
let current: Timer | null | undefined // undefined until it was read

const isTimer = (t: unknown): t is Timer => {
  const { goalId, day, title, minutes, endsAt } = (t ?? {}) as Partial<Timer>
  return typeof goalId === 'string' && typeof day === 'string' && typeof title === 'string' && typeof minutes === 'number' && typeof endsAt === 'number'
}

/** The timer of today, if there is one. */
export function timerNow(): Timer | undefined {
  if (current === undefined) {
    try {
      const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
      current = isTimer(kept) ? kept : null
    } catch {
      current = null
    }
  }
  return current?.day === dateOf(new Date()) ? current : undefined
}

export function startTimer(step: Omit<Timer, 'day' | 'endsAt'>): Timer {
  current = { ...step, day: dateOf(new Date()), endsAt: Date.now() + step.minutes * 60_000 }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // It counts until the app is closed.
  }
  return current
}

export function dropTimer(): void {
  current = null
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing could have been saved either.
  }
}

const secondsTo = (timer?: Timer) => (timer ? Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000)) : 0)

/** Whole seconds until the timer ends, counted again twice a second. */
export function useSecondsLeft(timer?: Timer): number {
  const [, again] = useState(0)
  useEffect(() => {
    if (!timer || secondsTo(timer) === 0) return
    const beat = setInterval(() => {
      again((n) => n + 1)
      if (secondsTo(timer) === 0) clearInterval(beat)
    }, 500)
    return () => clearInterval(beat)
  }, [timer])
  return secondsTo(timer)
}

/** 125 seconds is "2:05". */
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
