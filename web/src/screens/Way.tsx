import type { Goal } from '../lib/api'
import { percentOf, progressOf, wayOf } from '../lib/progress'
import { t } from '../lib/words'

/** How far along the goal is, as a line. */
export function Way({ goal }: { goal: Goal }) {
  if (progressOf(goal) === undefined && !goal.reached) return null
  const percent = percentOf(goal)
  return (
    <div className="way">
      <div className="line" role="img" aria-label={t('{percent}% of the way', { percent })}><i className="walked" style={{ width: `${percent}%` }} /><i className="dot" style={{ left: `${percent}%` }} /></div>
      <p>{wayOf(goal)}</p>
    </div>
  )
}
