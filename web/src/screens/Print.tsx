import type { ReactNode } from 'react'
import { photoUrl, type Goal } from '../lib/api'
import { saturation } from '../lib/color'

/** A goal as a printed photo on the wall, as colorful as its progress; children are the words below it. */
export function Print({ goal, children }: { goal: Goal; children: ReactNode }) {
  return (
    <li className="print">
      {goal.photoVersion
        ? <div className="print-photo"><img src={photoUrl(goal)} alt="" style={{ filter: `saturate(${saturation(goal.steps)})` }} /></div>
        : <p className="print-photo">{goal.why}</p>}
      <div className="caption">{children}</div>
    </li>
  )
}
