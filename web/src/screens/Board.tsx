import type { CSSProperties } from 'react'
import type { Goal } from '../lib/api'
import { ideaFor, sentenceFor } from '../lib/ideas'
import { fillBoard } from '../lib/photos'
import { boardYear } from '../lib/progress'
import { useWide } from '../lib/wide'
import { Drawn, Flourish } from './Icons'

/** Left, top, width, height and turn; true where words go. All in percent of the board. */
type Place = [x: number, y: number, width: number, height: number, turn: number, dark?: true]

const TALL: Place[] = [
  [-1, -1, 28, 21, 0, true], [26, -1, 17, 18, 0.5], [42, -1, 40, 17, -0.3], [81, -1, 21, 21, 0, true],
  [-1, 19, 22, 14, 0.4], [20, 16, 21, 21, -0.3, true], [40, 12, 25, 26, 0.4, true], [64, 15, 38, 20, -0.3, true],
  [-1, 32, 23, 20, -0.4], [21, 36, 20, 16, 0.4], [40, 37, 24, 16, 0], [62, 33, 19, 20, 0.5], [80, 34, 22, 20, -0.4],
  [-1, 51, 25, 20, 0.3], [23, 51, 19, 20, -0.4], [40, 52, 24, 20, 0], [62, 52, 20, 16, 0.4], [80, 53, 22, 18, -0.3],
  [-1, 70, 23, 17, -0.3], [21, 70, 23, 18, 0.4], [42, 71, 20, 17, -0.4], [60, 67, 42, 19, 0.2, true],
  [-1, 86, 32, 16, 0.2, true], [30, 87, 37, 15, -0.3], [65, 84, 37, 18, 0.3],
]
const WIDE: Place[] = [12, 14, 11, 15, 13, 12, 12, 11].flatMap((width, i, all): Place[] => {
  const x = all.slice(0, i).reduce((sum, w) => sum + w, 0)
  const heights = [[34, 28, 38], [26, 42, 32], [38, 30, 32], [30, 38, 32], [36, 26, 38], [28, 40, 32], [36, 30, 34], [30, 36, 34]][i]!
  return heights.map((height, j): Place => {
    const y = heights.slice(0, j).reduce((sum, h) => sum + h, 0)
    const turn = [0.3, -0.3, 0.4, 0][(i + j) % 4]!
    const dark = [2, 3, 8, 9, 14, 15, 19].includes(i * 3 + j)
    return dark ? [x - 0.5, y - 0.7, width + 1, height + 1.4, turn, true] : [x - 0.5, y - 0.7, width + 1, height + 1.4, turn]
  })
})
const SPOTS = {
  tall: { places: TALL, goals: [[52, 36], [79, 11], [20, 30], [79, 26], [25, 67], [76, 63]], lines: [[24, 14], [79, 77], [24, 86]] },
  wide: { places: WIDE, goals: [[19, 13], [71, 15], [31.5, 83], [83, 50], [71, 82], [19, 47]], lines: [[44.5, 15], [58.5, 80], [8, 80]] },
}

const spot = ([x, y]: number[]): CSSProperties => ({ left: `${x}%`, top: `${y}%` })

/** The vision board: photos from edge to edge, with every goal's sentence on them. */
export function Board({ goals, lines, onOpen }: { goals: Goal[]; lines: string[]; onOpen: (id: string) => void }) {
  const { places, ...spots } = SPOTS[useWide() ? 'wide' : 'tall']
  const pictures = fillBoard(goals, places.map((p) => p[5] === true))
  const shown = goals.slice(0, spots.goals.length)
  return (
    <section className="collage" aria-label="Vision board">
      {places.map(([x, y, width, height, turn], i) => (
        <img key={i} src={pictures[i]} alt="" style={{ left: `${x}%`, top: `${y}%`, width: `${width}%`, height: `${height}%`, rotate: `${turn}deg` }} />
      ))}
      <div className="tint" />
      <h1 className="year pool"><Flourish />{boardYear()}</h1>
      <ul>
        {shown.map((g, i) => (
          <li key={g.id} className="say pool" style={spot(spots.goals[i]!)}>
            <button onClick={() => onOpen(g.id)} aria-label={`Open ${g.title}`}>{g.line || sentenceFor(g.title)}<Drawn name={ideaFor(g.title).icon} /></button>
          </li>
        ))}
        {lines.slice(0, spots.lines.length).map((line, i) => (
          <li key={line + i} className="say pool" style={spot(spots.lines[i]!)}>{line}<Drawn name={i === 1 ? 'star' : 'heart'} /></li>
        ))}
      </ul>
    </section>
  )
}
