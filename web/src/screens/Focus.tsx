import { useEffect, useState } from 'react'
import { api, extraFor, messageOf, stepFor, type Goal } from '../lib/api'
import { energyToday } from '../lib/energy'
import { dateOf } from '../lib/month'
import { clock, dropTimer, startTimer, useSecondsLeft, useTimer } from '../lib/timer'
import { t } from '../lib/words'
import { Photo } from './Photo'

const MINUTES = [5, 15, 25]

interface Props {
  goal: Goal
  picture: string
  disabled: boolean
  onDone: (step: string, today: boolean) => void // after the step was saved, for today or for the day the timer started
  onLeave: () => void
}

/** One step and a timer, for the days when starting is the hard part. */
export function Focus({ goal, picture, disabled, onDone, onLeave }: Props) {
  const any = useTimer()
  const timer = any?.goalId === goal.id ? any : undefined
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const left = useSecondsLeft(any)
  const running = timer !== undefined && left > 0
  const level = timer?.level ?? energyToday()
  const title = timer?.title ?? stepFor(goal, level)
  const extra = timer ? timer.extra : extraFor(goal, level)
  useScreenOn(running)
  useEffect(() => {
    if (!timer) return
    const end = setTimeout(() => navigator.vibrate?.([200, 100, 200]), Math.max(0, timer.endsAt - Date.now()))
    return () => clearTimeout(end)
  }, [timer])

  const start = (minutes: number) => startTimer({ goalId: goal.id, title, extra, level, pieceId: timer ? timer.pieceId : goal.next?.id, minutes })

  async function done() {
    if (busy) return
    setBusy(true)
    setError('')
    // Past midnight the step still belongs to the day it was started on.
    const before = timer && timer.day !== dateOf(new Date()) ? timer.day : undefined
    try {
      await api.markDone(goal.id, level, level === 'low' ? undefined : timer ? timer.pieceId : goal.next?.id, before)
      dropTimer()
      onDone(title, before === undefined)
    } catch (e) {
      setError(messageOf(e))
      setBusy(false)
    }
  }

  return (
    <article className="opened focus">
      <div className="big">
        <Photo src={picture} width="(min-width: 800px) 50vw, 100vw" />
        <h1>{title}</h1>
      </div>
      <div className="stack">
        <h2>{goal.title}</h2>
        {extra && <p>{t('Then: {step}', { step: extra })}</p>}
        {!timer && (
          <>
            {any && left > 0 && <p>{t('The timer for "{step}" is still running. Starting here ends it.', { step: any.title })}</p>}
            <p>{t("Start with five minutes. If you don't feel like it after that, you may stop.")}</p>
            <div className="row">
              {MINUTES.map((m, i) => <button key={m} className={i === 0 ? 'primary' : 'secondary'} disabled={disabled} onClick={() => start(m)}>{t('{n} minutes', { n: m })}</button>)}
            </div>
          </>
        )}
        {timer && running && (
          <>
            <p className="time" role="timer" aria-label={t('Time left')}>{clock(left)}</p>
            <div className="line" aria-hidden="true"><i className="walked" style={{ width: `${100 - (left / (timer.minutes * 60)) * 100}%` }} /><i className="dot" style={{ left: `${100 - (left / (timer.minutes * 60)) * 100}%` }} /></div>
            <p className="soft">{t('It keeps counting when you leave this page.')}</p>
          </>
        )}
        <p role="status" className="up">{timer && !running && t('Time is up. Did you do it?')}</p>
        {error && <p role="alert">{error}</p>}
        {timer && (
          <div className="row">
            <button className="primary" disabled={busy || disabled} onClick={() => void done()}>{t('I did it')}</button>
            {!running && <button className="secondary" disabled={busy} onClick={() => start(5)}>{t('5 more minutes')}</button>}
            <button className="secondary" disabled={busy} onClick={() => { dropTimer(); if (!running) onLeave() }}>{running ? t('Stop the timer') : t('Not yet')}</button>
          </div>
        )}
      </div>
    </article>
  )
}

/** Keeps the screen on, where the browser can, so the end is not missed. */
function useScreenOn(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | undefined
    let over = false
    const ask = () => {
      if (document.visibilityState !== 'visible') return // the browser lets go of it by itself
      navigator.wakeLock.request('screen').then((got) => { if (over) void got.release(); else lock = got }).catch(() => {}) // for example when the battery is low
    }
    ask()
    document.addEventListener('visibilitychange', ask)
    return () => {
      over = true
      document.removeEventListener('visibilitychange', ask)
      void lock?.release().catch(() => {})
    }
  }, [on])
}
