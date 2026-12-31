import type { Goal } from '../lib/api'
import { colorsOf } from '../lib/ideas'
import { dayName } from '../lib/month'
import { pictureOf, picturesOf } from '../lib/photos'
import { tinted } from '../lib/tinted'
import { t } from '../lib/words'
import type { Entry } from './Past'
import { Photo } from './Photo'

/** Everything that was done on one day, with photos. */
export function Entries({ goals, list }: { goals: Goal[]; list: Entry[] }) {
  const pictures = picturesOf(goals)
  const colors = colorsOf(goals)
  return <ul>{list.map(({ goal, what }) => <li key={goal.id} style={tinted(colors.get(goal.id))}><Photo src={pictureOf(goal, pictures)} width="160px" /><span>{goal.title}{what && <small>{what}</small>}</span></li>)}</ul>
}

/** The day that was tapped. */
export function ThatDay({ goals, date, list }: { goals: Goal[]; date: string; list: Entry[] }) {
  return (
    <div className="that-day" role="status">
      <h3>{dayName(new Date(`${date}T00:00:00`))}, {list.length === 1 ? t('1 goal') : t('{n} goals', { n: list.length })}</h3>
      <Entries goals={goals} list={list} />
    </div>
  )
}
