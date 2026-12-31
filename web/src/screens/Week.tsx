import type { Goal } from '../lib/api'
import { dateOf } from '../lib/month'
import { pictureOf } from '../lib/photos'
import { locale, t } from '../lib/words'
import { Check } from './Icons'
import { Photo } from './Photo'

/** The seven days, as Dimmer planned them. */
export function Week({ goals, today, pictures }: { goals: Goal[]; today: Date; pictures: Map<string, string[]> }) {
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7))
  const days = Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i))
    // Days that passed without a step need no room.
    .filter((day) => dateOf(day) >= dateOf(today) || goals.some((g) => g.week.some((d) => d.date === dateOf(day))))
  return (
    <section className="week" aria-label={t('This week')}>
      <h2>{t('This week')}</h2>
      <ol>
        {days.map((day) => {
          const date = dateOf(day)
          const steps = goals.flatMap((goal) => goal.week.filter((d) => d.date === date).map((d) => ({ goal, done: d.done || (goal.doneToday && date === dateOf(today)) })))
          return (
            <li key={date} aria-current={date === dateOf(today) ? 'date' : undefined}>
              <h3>{day.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric' })}</h3>
              {steps.length === 0 && <p className="soft">{t('free')}</p>}
              {steps.map(({ goal, done }) => (
                <div key={goal.id} data-done={done}>
                  <Photo src={pictureOf(goal, pictures)} width="(min-width: 1000px) 200px, 40vw" loading="lazy" />
                  <p>{goal.title}{done && <span className="sr-only">, {t('done')}</span>}</p>
                  {done && <Check />}
                </div>
              ))}
            </li>
          )
        })}
      </ol>
      <p className="soft">{t('Dimmer picks the days. A step you skip moves to a freer day, and a full week is never carried over.')}</p>
    </section>
  )
}
