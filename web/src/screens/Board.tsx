import { useState } from 'react'
import { stepCount, stepFor, type Goal } from '../lib/api'
import { useColumns } from '../lib/columns'
import { colorsOf, ideaFor, sentenceFor } from '../lib/ideas'
import { move } from '../lib/motion'
import { picturesOf } from '../lib/photos'
import { inColumns, pinsFor, type Pin } from '../lib/pins'
import { boardYear, progressOf } from '../lib/progress'
import { tinted } from '../lib/tinted'
import { Drawn, Flourish, Mix, Up } from './Icons'
import { Photo } from './Photo'
import { Way } from './Way'
import { t } from '../lib/words'

const sayingOf = (goal: Goal) => goal.line || sentenceFor(goal)
/** A new arrangement every day, by the person's own calendar. */
const daySeed = () => { const d = new Date(); return d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate() }

interface Props {
  goals: Goal[]
  lines: string[]
  opened?: string // a goal whose picture is opened
  onPin: (goalId: string) => void
  onGoal: (goalId: string) => void
  onShare: () => void
}

/** The vision board: pictures, sentences and how far each goal is, in columns to scroll through. */
export function Board({ goals, lines, opened, onPin, onGoal, onShare }: Props) {
  const count = useColumns()
  const [seed, setSeed] = useState(daySeed)
  const [tapped, setTapped] = useState<{ id: string; goalId: string; src?: string }>() // the pin that grows into the opened picture
  const goal = goals.find((g) => g.id === opened)
  if (goal) return <Opened goal={goal} pictures={picturesOf([goal]).get(goal.id)!} tapped={tapped?.goalId === goal.id ? tapped : undefined} onGoal={() => onGoal(goal.id)} />

  const colors = colorsOf(goals)
  const columns = inColumns(pinsFor(goals, lines.filter(Boolean), seed), count, 0.7)
  const open = (pin: Pin, id: string) => { setTapped({ id: pin.id, goalId: id, src: 'src' in pin ? pin.src : undefined }); onPin(id) }
  return (
    <section className="board" aria-label={t('Vision board')}>
      <div className="columns" data-count={count}>
        {columns.map((pins, i) => (
          <div key={i} className="column">
            {i === 0 && <h1 className="year"><Flourish />{boardYear()}</h1>}
            <ul>
              {pins.map((pin) => <PinCard key={pin.id} pin={pin} width={`${Math.ceil(100 / count)}vw`} color={'goal' in pin && pin.goal ? colors.get(pin.goal.id) : undefined} onOpen={(id) => open(pin, id)} />)}
            </ul>
          </div>
        ))}
      </div>
      <div className="mix">
        <button onClick={() => move(() => setSeed((old) => old + 7919))}><Mix />{t('Mix it up')}</button>
        <button onClick={onShare}><Up />{t('Share')}</button>
      </div>
    </section>
  )
}

function PinCard({ pin, width, color, onOpen }: { pin: Pin; width: string; color?: string; onOpen: (goalId: string) => void }) {
  const style = { viewTransitionName: `pin-${pin.id}`, ...tinted(color) }
  if (pin.kind === 'words') return <li className="pin words" style={style}><p>{pin.text}</p><Drawn name="heart" /></li>
  if (pin.kind === 'way') {
    const { goal } = pin
    return (
      <li className="pin about" style={style}>
        <button onClick={() => onOpen(goal.id)}>
          <b>{goal.title}</b>
          {progressOf(goal) === undefined ? <span>{t('{steps} so far', { steps: stepCount(goal.steps) })}</span> : <Way goal={goal} />}
          <span>{t('Next: {step}', { step: stepFor(goal, 'medium') })}</span>
        </button>
      </li>
    )
  }
  const { goal, src } = pin
  const photo = <Photo src={src} width={width} loading="lazy" style={{ aspectRatio: `1 / ${pin.height}` }} />
  if (!goal) return <li className="pin" style={style}>{photo}</li>
  return (
    <li className="pin" data-say={pin.kind === 'say'} style={style}>
      <button aria-label={pin.kind === 'say' ? undefined : t('{goal}, picture', { goal: goal.title })} onClick={() => onOpen(goal.id)}>
        {photo}
        {pin.kind === 'say' && <span className="say">{sayingOf(goal)}<Drawn name={ideaFor(goal).icon} /></span>}
      </button>
    </li>
  )
}

/** One goal's pictures up close, with what to do about it today. */
function Opened({ goal, pictures, tapped, onGoal }: { goal: Goal; pictures: string[]; tapped?: { id: string; src?: string }; onGoal: () => void }) {
  const first = tapped?.src ?? pictures[goal.photoVersion ? 1 : 0]!
  return (
    <article className="opened">
      <div className="big" style={{ viewTransitionName: tapped ? `pin-${tapped.id}` : undefined }}>
        <Photo src={first} width="(min-width: 800px) 50vw, 100vw" />
        <h1>{sayingOf(goal)}</h1>
      </div>
      <div className="stack">
        <h2>{goal.title}</h2>
        {goal.why && <p className="why">{goal.why}</p>}
        <Way goal={goal} />
        <p>{t('Next: {step}', { step: stepFor(goal, 'medium') })}</p>
        <button className="primary" onClick={onGoal}>{t('Open this goal')}</button>
        <div className="more-photos">{pictures.filter((src) => src !== first).map((src) => <Photo key={src} src={src} width="25vw" loading="lazy" />)}</div>
      </div>
    </article>
  )
}
