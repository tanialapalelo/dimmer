import type { Goal } from '../lib/api'
import { amount, progressOf } from '../lib/progress'
import { t } from '../lib/words'

/** How far along the goal is, as a line. */
export function Way({ goal }: { goal: Goal }) {
  const way = progressOf(goal)
  if (way === undefined) return null
  const percent = Math.round(Math.min(1, Math.max(0, way)) * 100)
  return (
    <div className="way">
      <div className="line" role="img" aria-label={t('{percent}% of the way', { percent })}><i className="walked" style={{ width: `${percent}%` }} /><i className="dot" style={{ left: `${percent}%` }} /></div>
      <p>{goal.target !== null ? t('{now} of {target}', { now: amount(goal.value ?? goal.start ?? 0, goal.unit), target: amount(goal.target, goal.unit) }) : t('{percent}% of the pieces done', { percent })}</p>
    </div>
  )
}
