import { useState } from 'react'
import { stepCount, type Goal } from '../lib/api'
import { colorsOf } from '../lib/ideas'
import { dateOf, dayName, daysOf, monthName } from '../lib/month'
import { pictureOf, picturesOf } from '../lib/photos'
import { tinted } from '../lib/tinted'
import { t } from '../lib/words'
import { Past } from './Past'
import { Photo } from './Photo'

const PER_DAY = 4 // more photos than this are too small to recognize

/** A month where every finished step fills its day with the goal's photo. A tap on a day names all of them. */
export function Calendar({ goals, month }: { goals: Goal[]; month: string }) {
  const [open, setOpen] = useState('')
  const today = dateOf(new Date())
  const { days, empty } = daysOf(month)
  const pictures = picturesOf(goals)
  const colors = colorsOf(goals)
  return (
    <Past goals={goals} months={[month]} from={`${month}-01`} to={`${month}-31`} look="calendar" title={monthName(month)} about={(_, steps) => stepCount(steps) + (steps ? `. ${t('Tap a day to see all of it.')}` : '')}>
      {(done) => {
        const shown = done.get(open)
        return (
          <>
            <div className="weekdays" aria-hidden="true">{[...t('MTWTFSS')].map((d, i) => <span key={i}>{d}</span>)}</div>
            <ol aria-label={monthName(month)}>
              {days.map((day, i) => {
                const date = dateOf(day)
                const list = done.get(date) ?? []
                const photos = list.length > PER_DAY ? PER_DAY - 1 : list.length // the last place says how many more
                return (
                  <li key={date} aria-current={date === today ? 'date' : undefined} data-photos={Math.min(list.length, PER_DAY)} data-open={(list.length > 0 && open === date) || undefined} style={i === 0 ? { gridColumnStart: empty + 1 } : undefined}>
                    {list.length === 0 ? i + 1 : <button type="button" aria-expanded={open === date} onClick={() => setOpen(open === date ? '' : date)}><span className="sr-only">{dayName(day)}: {list.map((g) => g.title).join(', ')}</span></button>}
                    {list.slice(0, photos).map((g) => <Photo key={g.id} src={pictureOf(g, pictures)} width="15vw" />)}
                    {list.length > photos && <b aria-hidden="true">+{list.length - photos}</b>}
                  </li>
                )
              })}
            </ol>
            {shown && (
              <div className="that-day" role="status">
                <h3>{dayName(new Date(`${open}T00:00:00`))}, {stepCount(shown.length)}</h3>
                <ul>{shown.map((g) => <li key={g.id} style={tinted(colors.get(g.id))}><Photo src={pictureOf(g, pictures)} width="160px" /><span>{g.title}</span></li>)}</ul>
              </div>
            )}
          </>
        )
      }}
    </Past>
  )
}
