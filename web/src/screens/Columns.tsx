import type { CSSProperties, LiHTMLAttributes, ReactNode } from 'react'
import { stepFor, type Goal } from '../lib/api'
import { useColumns } from '../lib/columns'
import { colorsOf, ideaFor } from '../lib/ideas'
import { YEAR_ON_BOARD, inColumns, sayOf, type Pin } from '../lib/pins'
import { boardYear, progressOf, wayOf } from '../lib/progress'
import { tinted } from '../lib/tinted'
import { fromServer, t } from '../lib/words'
import { Drawn, Flourish } from './Icons'
import { Photo } from './Photo'
import { Way } from './Way'

interface Props {
  count?: number // how many columns; as many as fit without it
  example?: boolean // the page around it has a title of its own
  goals: Goal[]
  pins: Pin[]
  more?: (pin: Pin) => LiHTMLAttributes<HTMLLIElement>
  children: (pin: Pin, face: ReactNode) => ReactNode // what a pin looks like, made into something to tap
}

/** The pins of a board, in as many columns as fit. */
export function Columns({ goals, pins, more, count: fixed, example, children }: Props) {
  const fitting = useColumns()
  const count = fixed ?? fitting
  const Year = example ? 'p' : 'h1'
  const colors = colorsOf(goals)
  const width = `${Math.ceil(100 / count)}vw`
  return (
    <div className="columns" data-count={count}>
      {inColumns(pins, count, YEAR_ON_BOARD).map((column, i) => (
        <div key={i} className="column">
          {i === 0 && <Year className="year"><Flourish />{boardYear()}</Year>}
          <ul>
            {column.map((pin) => {
              const color = 'goal' in pin && pin.goal ? colors.get(pin.goal.id) : undefined
              const style = { viewTransitionName: `pin-${pin.id}`, '--height': pin.height, ...tinted(color) } as CSSProperties
              return <li key={pin.id} className={KIND[pin.kind]} data-say={sayOf(pin) !== undefined} style={style} {...more?.(pin)}>{children(pin, <Face pin={pin} width={width} />)}</li>
            })}
          </ul>
        </div>
      ))}
    </div>
  )
}

const KIND = { say: 'pin', photo: 'pin', way: 'pin about', words: 'pin words' }

function Face({ pin, width }: { pin: Pin; width: string }) {
  if (pin.kind === 'words') return <><span className="quote">{fromServer(pin.text)}</span><Drawn name="heart" /></>
  if (pin.kind === 'way') {
    const { goal } = pin
    return (
      <>
        <b>{goal.title}</b>
        {progressOf(goal) === undefined ? <span>{wayOf(goal)}</span> : <Way goal={goal} />}
        {!goal.reached && <span>{t('Next: {step}', { step: stepFor(goal, 'medium') })}</span>}
      </>
    )
  }
  const say = sayOf(pin)
  return (
    <>
      <Photo src={pin.src} width={width} loading="lazy" style={{ aspectRatio: `1 / ${pin.height}` }} />
      {say && <span className="say">{say}<Drawn name={pin.goal ? ideaFor(pin.goal).icon : 'heart'} /></span>}
    </>
  )
}
