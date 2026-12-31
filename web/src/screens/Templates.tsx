import { useRef, useState } from 'react'
import { api, messageOf } from '../lib/api'
import { TEMPLATES, ideaFor, type Topic } from '../lib/ideas'
import { ready } from '../lib/photos'
import { boardYear } from '../lib/progress'
import { tinted } from '../lib/tinted'
import { t } from '../lib/words'
import { Banner } from './Banner'
import { Check } from './Icons'
import { Photo } from './Photo'

/** The more goals, the fewer days for each, so the week stays doable. */
const perWeekFor = (goals: number) => (goals <= 3 ? 3 : goals <= 5 ? 2 : 1)

/** The first screen of a new board: tap what you want, and Dimmer writes the steps. */
export function Templates({ onStart, onOwn, onSaved }: { onStart: () => void; onOwn: () => void; onSaved: () => Promise<void> }) {
  const [picked, setPicked] = useState<Topic[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState<Topic[]>([]) // saved already, when a later one failed
  const made = useRef(new Map<Topic, { key: string; id?: string }>()) // so a second try never makes a goal twice

  const toggle = (topic: Topic) => setPicked((old) => (old.includes(topic) ? old.filter((p) => p !== topic) : [...old, topic]))

  async function start() {
    if (busy) return
    onStart()
    setBusy(true)
    setError('')
    try {
      for (const topic of picked) {
        const idea = ideaFor({ title: '', topic })
        const goal = made.current.get(topic) ?? { key: crypto.randomUUID() }
        made.current.set(topic, goal)
        const kind = idea.kind === 'habit' ? 'habit' : 'project' // a number needs an amount, which this screen doesn't ask
        goal.id ??= (await api.createGoal({
          key: goal.key, kind, days: [], topic, title: idea.title, why: '', line: idea.line, stepLow: idea.low, stepMedium: idea.medium, stepFull: idea.full,
          perWeek: perWeekFor(picked.length), deadline: kind === 'habit' ? null : `${boardYear()}-12-31`, start: null, target: null, unit: '',
        })).id
        setCreated((old) => [...old, topic])
        if (kind === 'project') await api.setPieces(goal.id, idea.steps.map((title) => ({ title })))
      }
      await onSaved()
    } catch (e) {
      setError(messageOf(e))
      setBusy(false)
    }
  }

  return (
    <>
      <Banner of="goals"><h1>{t('What do you want in {year}?', { year: boardYear() })}</h1></Banner>
      <div className="templates stack">
        <p>{t('Tap everything you want this year. Dimmer writes the small steps, and gives each goal fewer days when you pick many. You can change it all later, and add goals of your own.')}</p>
        <ul className="tiles">
          {TEMPLATES.map((topic) => {
            const idea = ideaFor({ title: '', topic })
            const on = picked.includes(topic)
            return (
              <li key={topic} style={tinted(idea.color)}>
                <button aria-pressed={on} disabled={busy || created.includes(topic)} onClick={() => toggle(topic)}>
                  <Photo src={ready(idea.photos[0]!)} width="(min-width: 800px) 280px, 45vw" />
                  <b>{idea.title}</b>
                  <i><Check /></i>
                </button>
              </li>
            )
          })}
        </ul>
        {error && <p role="alert">{error}</p>}
        <div className="start">
          {picked.length > 0 && <button className="primary" disabled={busy} onClick={() => void start()}>{busy ? t('Making your board…') : picked.length === 1 ? t('Start with 1 goal') : t('Start with {n} goals', { n: picked.length })}</button>}
          <button className="secondary" disabled={busy} onClick={onOwn}>{t('Write my own goal')}</button>
        </div>
      </div>
    </>
  )
}
