import { useState } from 'react'
import { tileOf, wordsOf, type Choice } from '../lib/catalog'
import { howMany } from '../lib/counts'
import { setCurrency } from '../lib/currency'
import { QUESTIONS, isMoney, moneyFor, optionsOf, otherMoney, takesDate, type Answers, type Ask } from '../lib/fit'
import { ideaFor } from '../lib/ideas'
import { ready } from '../lib/photos'
import { tinted } from '../lib/tinted'
import { t } from '../lib/words'
import { Money } from './Currency'
import { DateInput } from './DatePick'
import { Photo } from './Photo'

interface Props {
  choice: Choice
  at: number
  of: number
  answers: Answers
  onNext: (answers: Answers) => void
  onSkip: () => void // everything that is left
  onBack: () => void
}

/** One or two questions about a goal. Without an answer Dimmer makes a good guess. */
export function Questions({ choice, at, of, answers, onNext, onSkip, onBack }: Props) {
  const [given, setGiven] = useState<Answers>(() => (choice.asks.some(isMoney) ? { ...answers, currency: moneyFor(answers) } : answers))
  const say = (ask: Ask, value: string) => setGiven((old) => ({ ...old, [ask]: old[ask] === value ? undefined : value }))
  const any = choice.asks.some((ask) => given[ask])
  return (
    <div className="ask" style={tinted(ideaFor({ title: '', topic: choice.topic }).color)}>
      <figure><Photo src={ready(choice.photo)} width="(min-width: 800px) 50vw, 100vw" /><figcaption><h1>{tileOf(choice)}</h1>{of > 1 && <p>{t('Goal {n} of {all}', { n: at + 1, all: of })}</p>}</figcaption></figure>
      <div className="stack">
        {choice.asks.map((ask) => {
          const options = optionsOf(ask, choice, moneyFor(given))
          const own = given[ask] !== undefined && !options.some((o) => o.value === given[ask]) ? given[ask] : ''
          return (
            <fieldset key={ask} className="stack">
              <legend>{ask === 'count' ? howMany(wordsOf(choice).unit ?? '') : t(QUESTIONS[ask])}</legend>
              <div className="answers">
                {options.map((o) => <button key={o.value} type="button" className="word" aria-pressed={given[ask] === o.value} onClick={() => say(ask, o.value)}>{o.label}</button>)}
              </div>
              {isMoney(ask) && <Money value={moneyFor(given)} onPick={(next) => { setCurrency(next); setGiven((old) => otherMoney(old, next)) }} />}
              {takesDate(ask) && <div className="own-date"><span>{t('Or a date of your own:')}</span><DateInput label={t('A date of your own')} value={own} onPick={(date) => setGiven((old) => ({ ...old, [ask]: date }))} /></div>}
            </fieldset>
          )
        })}
        <div className="row go">
          <button className="primary" onClick={() => onNext(given)}>{!any ? t('Skip') : at + 1 < of ? t('Next goal') : t('Show my plan')}</button>
          <button className="secondary" onClick={onBack}>{t('Back')}</button>
          {of > 1 && at + 1 < of && <button className="word" onClick={onSkip}>{t('Skip all questions')}</button>}
        </div>
      </div>
    </div>
  )
}
