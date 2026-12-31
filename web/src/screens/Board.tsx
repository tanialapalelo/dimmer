import { useState } from 'react'
import { stepFor, type Arranged, type Goal, type Me } from '../lib/api'
import { sayingOf } from '../lib/ideas'
import { move } from '../lib/motion'
import { picturesOf } from '../lib/photos'
import { arrangedPins, pinsFor, titleOf, type Pin } from '../lib/pins'
import type { Change } from '../lib/arrangement'
import { Arrange } from './Arrange'
import { Columns } from './Columns'
import { Forward, Mix, Move, Pencil, Up } from './Icons'
import { Photo } from './Photo'
import { Share } from './Share'
import { Way } from './Way'
import { Hint } from './Hint'
import { t } from '../lib/words'

/** A new arrangement every day, by the person's own calendar. */
const daySeed = () => { const d = new Date(); return d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate() }

interface Props {
  goals: Goal[]
  me: Me
  board: Arranged
  opened?: string // a goal whose picture is opened
  arranging: boolean | 'words' // 'words' starts with writing some
  sharing: boolean
  checking: boolean // the board may still be an old copy, so arranging it would undo what another phone did
  onPin: (goalId: string) => void
  onGoal: (goalId: string) => void
  onShare: () => void
  onArrange: (how: true | 'words') => void
  onChange: Change
  onDone: () => void
}

/** The vision board: pictures, sentences and how far each goal is, in columns to scroll through. */
export function Board({ goals, me, board, opened, arranging, sharing, checking, onPin, onGoal, onShare, onArrange, onChange, onDone }: Props) {
  const [seed, setSeed] = useState(daySeed)
  const [tapped, setTapped] = useState<{ id: string; goalId: string; src?: string }>() // the pin that grows into the opened picture
  const goal = goals.find((g) => g.id === opened)
  if (goal) return <Opened goal={goal} pictures={picturesOf([goal]).get(goal.id)!} tapped={tapped?.goalId === goal.id ? tapped : undefined} onGoal={() => onGoal(goal.id)} />

  const mixed = pinsFor(goals, me.boardLines, seed, board.photos)
  if (arranging && !checking) return <Arrange goals={goals} me={me} board={board} mixed={mixed} writing={arranging === 'words'} onChange={onChange} onDone={onDone} />
  if (sharing) return <Share key={String(checking)} goals={goals} me={me} board={board} mixed={mixed} checking={checking} onChange={onChange} />
  const pins = board.pins ? arrangedPins(board.pins, goals, me.boardLines, board.photos).on : mixed
  const open = (pin: Pin, id: string) => { setTapped({ id: pin.id, goalId: id, src: 'src' in pin ? pin.src : undefined }); onPin(id) }
  return (
    <section className="board" data-kept={board.pins !== null} aria-label={t('Vision board')}>
      <Hint of="board" />
      <Columns goals={goals} pins={pins}>
        {(pin, face) => {
          const goal = 'goal' in pin ? pin.goal : undefined
          return goal ? <button aria-label={pin.kind === 'photo' ? titleOf(pin) : undefined} onClick={() => open(pin, goal.id)}>{face}<i className="opens"><Forward /></i></button> : face
        }}
      </Columns>
      <div className="mix">
        <button disabled={checking} onClick={() => onArrange('words')}><Pencil />{t('Add words')}</button>
        <button disabled={checking} onClick={() => onArrange(true)}><Move />{t('Arrange')}</button>
        {!board.pins && <button onClick={() => move(() => setSeed((old) => old + 7919))}><Mix />{t('Mix it up')}</button>}
        <button onClick={onShare}><Up />{t('Share')}</button>
      </div>
    </section>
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
        {!goal.reached && <p>{t('Next: {step}', { step: stepFor(goal, 'medium') })}</p>}
        <button className="primary" onClick={onGoal}>{t('Open this goal')}</button>
        <div className="more-photos">{pictures.filter((src) => src !== first).map((src) => <Photo key={src} src={src} width="25vw" loading="lazy" />)}</div>
      </div>
    </article>
  )
}
