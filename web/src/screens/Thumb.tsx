import { photoUrl, type Goal } from '../lib/api'
import { goalColor } from '../lib/color'

/** A goal as a small picture: its photo, or its first letter on its color. */
export function Thumb({ goal }: { goal: Goal }) {
  return goal.photoVersion
    ? <img src={photoUrl(goal)} alt="" />
    : <span className="letter" aria-hidden="true" style={{ background: goalColor(goal.id) }}>{[...goal.title][0]?.toUpperCase()}</span>
}
