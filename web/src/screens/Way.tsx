import type { Goal } from '../lib/api'
import { amount, progressOf } from '../lib/progress'

/** How far along the goal is, as a line. */
export function Way({ goal }: { goal: Goal }) {
  const way = progressOf(goal)
  if (way === undefined) return null
  const percent = Math.round(Math.min(1, Math.max(0, way)) * 100)
  return (
    <div className="way">
      <div className="line" role="img" aria-label={`${percent}% of the way`}><i className="walked" style={{ width: `${percent}%` }} /><i className="dot" style={{ left: `${percent}%` }} /></div>
      <p>{goal.target !== null ? `${amount(goal.value ?? goal.start ?? 0, goal.unit)} of ${amount(goal.target, goal.unit)}` : `${percent}% of the pieces done`}</p>
    </div>
  )
}
