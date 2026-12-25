import type { ReactNode } from 'react'
import { photoUrl, type Goal } from '../lib/api'
import { saturation } from '../lib/color'

/** A goal as a printed photo on the wall, as colorful as its progress; children are the words below it. */
export function Print({ goal, children }: { goal: Goal; children: ReactNode }) {
  return (
    <li className="print">
      <div className="print-photo">
        {goal.photoVersion
          ? <img src={photoUrl(goal)} alt="" style={{ filter: `saturate(${saturation(goal.steps)})` }} />
          : <p>{goal.why}</p>}
      </div>
      <div className="caption">{children}</div>
    </li>
  )
}
