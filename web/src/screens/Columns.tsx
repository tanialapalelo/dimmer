import type { CSSProperties, LiHTMLAttributes, ReactNode } from 'react'
import { stepCount, stepFor, type Goal } from '../lib/api'
import { useColumns } from '../lib/columns'
import { colorsOf, ideaFor, sayingOf } from '../lib/ideas'
import { inColumns, type Pin } from '../lib/pins'
import { boardYear, progressOf } from '../lib/progress'
import { tinted } from '../lib/tinted'
import { fromServer, t } from '../lib/words'
import { Drawn, Flourish } from './Icons'
import { Photo } from './Photo'
import { Way } from './Way'

interface Props {
  goals: Goal[]
  pins: Pin[]
  more?: (pin: Pin) => LiHTMLAttributes<HTMLLIElement>
  children: (pin: Pin, face: ReactNode) => ReactNode // what a pin looks like, made into something to tap
}

/** The pins of a board, in as many columns as fit. */
export function Columns({ goals, pins, more, children }: Props) {
  const count = useColumns()
  const colors = colorsOf(goals)
  const width = `${Math.ceil(100 / count)}vw`
  return (
    <div className="columns" data-count={count}>
      {inColumns(pins, count, 0.7).map((column, i) => (
        <div key={i} className="column">
          {i === 0 && <h1 className="year"><Flourish />{boardYear()}</h1>}
          <ul>
            {column.map((pin) => {
              const color = 'goal' in pin && pin.goal ? colors.get(pin.goal.id) : undefined
              const style = { viewTransitionName: `pin-${pin.id}`, '--height': pin.height, ...tinted(color) } as CSSProperties
              return <li key={pin.id} className={KIND[pin.kind]} data-say={pin.kind === 'say'} style={style} {...more?.(pin)}>{children(pin, <Face pin={pin} width={width} />)}</li>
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
        {progressOf(goal) === undefined ? <span>{t('{steps} so far', { steps: stepCount(goal.steps) })}</span> : <Way goal={goal} />}
        <span>{t('Next: {step}', { step: stepFor(goal, 'medium') })}</span>
      </>
    )
  }
  return (
    <>
      <Photo src={pin.src} width={width} loading="lazy" style={{ aspectRatio: `1 / ${pin.height}` }} />
      {pin.kind === 'say' && pin.goal && <span className="say">{sayingOf(pin.goal)}<Drawn name={ideaFor(pin.goal).icon} /></span>}
    </>
  )
}
