import { useState, type ReactNode } from 'react'
import { extraFor, stepFor, type Goal, type Level } from '../lib/api'
import { useColumns } from '../lib/columns'
import { colorsOf, ideaFor, type Topic } from '../lib/ideas'
import { dateOf } from '../lib/month'
import { pictureOf, picturesOf, ready } from '../lib/photos'
import { pinsFor } from '../lib/pins'
import { boardYear } from '../lib/progress'
import { tinted } from '../lib/tinted'
import { t, type Text } from '../lib/words'
import { Columns } from './Columns'
import { Photo } from './Photo'
import { Energy, Row } from './Today'

const LINES = ['Small steps count.', 'I keep promises to myself.']

/** Goals to show what Dimmer does. They are made up, and say so. */
function examples(): Goal[] {
  const one = (topic: Topic, more: Partial<Goal> = {}): Goal => {
    const idea = ideaFor({ title: '', topic })
    return {
      id: `example-${topic}`, kind: 'habit', days: [], usual: [], doneLevel: '', added: 0, lastAmount: null, title: idea.title, why: '', line: idea.line, stepLow: idea.low, stepMedium: idea.medium, stepFull: idea.full, perWeek: 3, deadline: null,
      start: null, target: null, unit: '', topic, steps: 0, doneToday: false, doneStep: '', photoVersion: 0, started: dateOf(new Date()), value: null, checkedIn: null,
      pieces: [], next: null, week: [], yesterday: null, reached: null, note: '', ...more,
    }
  }
  return [one('run', { start: 0, target: 5, value: 3, unit: 'km' }), one('travel', { steps: 9 }), one('read', { start: 0, target: 12, value: 4, unit: ideaFor({ title: '', topic: 'read' }).unit ?? '' }), one('calm', { steps: 14 }), one('money', { steps: 6 })]
}

const FACTS: [string, string, Text, Text][] = [
  ['latte', '#5b2a5e', 'It picks the days', 'Say how often you want to work on a goal, and Dimmer spreads the steps over your week. It never picks more than three for one day, and they can show up in the calendar you already use.'],
  ['shoes', '#9a3b2e', 'It helps you start', 'A reminder at the time you choose, and a timer of five minutes for when you do not feel like it. If today is not the day, the step moves to another one.'],
  ['view', '#1f4a3c', 'It tells you if you are closer', 'There is nothing extra to fill in. From the steps you tick and the amounts you add, you see for each goal whether you are closer, on plan or standing still.'],
  ['lily', '#8a2a52', 'It stays yours', 'No name, no email, no ads and no trackers. You can download everything or delete it whenever you want.'],
]

/** What Dimmer is, for people who have no board here yet. children is the way in. */
export function Front({ children }: { children: ReactNode }) {
  const goals = examples()
  const columns = useColumns()
  return (
    <main className="page front">
      <header className="hero">
        <div className="sample" role="group" aria-label={t('An example of a board')}>
          <Columns goals={goals} pins={pinsFor(goals, LINES, 220)} count={columns > 3 ? columns - 2 : 2} example>{(pin, face) => (pin.kind === 'way' ? <div>{face}</div> : face)}</Columns>
        </div>
        <div className="welcome stack">
          <p className="brand">Dimmer</p>
          <h1>{t('Your {year} vision board, one small step a day', { year: boardYear() })}</h1>
          {children}
        </div>
      </header>
      <section className="try" aria-label={t('Try a day')}>
        <div className="stack">
          <h2>{t('Some days you have less to give')}</h2>
          <p>{t('Every goal has a small, a normal and a bigger step. Tell Dimmer how you feel, and today changes with you. Try it here, nothing is saved.')}</p>
        </div>
        <Day goals={goals.slice(0, 3)} />
      </section>
      <ul className="facts">
        {FACTS.map(([photo, color, title, text]) => (
          <li key={title} style={tinted(color)}>
            <Photo src={ready(photo)} width="(min-width: 800px) 25vw, 40vw" loading="lazy" />
            <div><h2>{t(title)}</h2><p>{t(text)}</p></div>
          </li>
        ))}
      </ul>
    </main>
  )
}

/** Today as it is in the app, with goals that are made up. */
function Day({ goals }: { goals: Goal[] }) {
  const [level, setLevel] = useState<Level>('low')
  const [done, setDone] = useState<string[]>([])
  const pictures = picturesOf(goals)
  const colors = colorsOf(goals)
  return (
    <div className="today">
      <Energy level={level} onPick={setLevel} />
      <ul className="todos" aria-label={t('An example of a day')}>
        {goals.map((g) => {
          const title = stepFor(g, level)
          return <Row key={g.id} title={title} extra={extraFor(g, level)} about={g.title} name={`${title}, ${g.title}`} done={done.includes(g.id)} disabled={false} picture={pictureOf(g, pictures)} color={colors.get(g.id)}
            save={async (on) => setDone((old) => (on ? [...old, g.id] : old.filter((id) => id !== g.id)))} />
        })}
      </ul>
    </div>
  )
}
