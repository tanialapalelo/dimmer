import { photoUrl, type Goal } from '../lib/api'
import { saturation } from '../lib/color'

/** A goal's photo, as colorful as its progress. */
export function Photo({ goal }: { goal: Goal }) {
  if (!goal.photoVersion) return <div className="no-photo" />
  return <img src={photoUrl(goal)} alt="" style={{ filter: `saturate(${saturation(goal.steps)})` }} />
}
