import type { ReactNode } from 'react'
import { countId } from '../lib/count'
import { ready } from '../lib/photos'
import { tinted } from '../lib/tinted'
import { t, type Text } from '../lib/words'
import { Banner } from './Banner'
import { Photo } from './Photo'

/** What the server wrote into the page. */
const meta = (name: string) => document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content ?? ''

/** Where to ask, if whoever runs this Dimmer filled it in. */
function contact(): { link: string; name: string } | undefined {
  const link = meta('contact')
  return /^(https:\/\/|mailto:)/.test(link) ? { link, name: link.replace(/^(https:\/\/|mailto:)/, '').replace(/\?.*$/, '') } : undefined
}

type Point = [Text, Text[], string, string]

/** Short points, each with only what is true for this Dimmer. */
function points(): Point[] {
  const online = !/^(localhost|127\.0\.0\.1)$/.test(location.hostname) // on someone's own computer there is no hosting and there are no backups
  return [
    ['What is saved', ['Your goals, notes, photos and settings, also on this device, and a cookie that keeps you signed in.', countId() ? 'No name and no email.' : 'No name, no email, no trackers.'], '#94405b', 'peony'],
    ['Who can see it', ['Your board is not public.', 'Anyone who has your restore link can open and change it, so keep that link to yourself.'], '#1f4a3c', 'arch'],
    ...(countId() ? [['What is counted', ['Which screens and buttons are used, the kind of device, the site you came from and roughly where you are. Never your goals or what you write, and without a cookie.', 'If your browser asks not to be tracked, nothing is counted.'], '#7a4a1e', 'latte'] satisfies Point] : []),
    ['What goes through others', ['Reminders go through the maker of your browser, and a calendar link through your calendar app, only if you turn them on.', ...(meta('ai') === 'on' ? ['An AI plan goes through Anthropic, only when you ask for one.' as const] : []), ...(online ? ['Dimmer itself runs at hosting companies.' as const] : [])], '#2c4a78', 'wing'],
    ['Take it along, or delete it', ['In Settings you can download everything, or delete it for good.', ...(online ? ['It is gone from the backups within 30 days.' as const] : [])], '#5b2a5e', 'page'],
  ]
}

export function Privacy() {
  const ask = contact()
  const card = (title: Text, color: string, photo: string, text: ReactNode) => (
    <li key={title} style={tinted(color)}>
      <Photo src={ready(photo)} width="(min-width: 1000px) 360px, 60vw" />
      <div>
        <h2>{t(title)}</h2>
        <p>{text}</p>
      </div>
    </li>
  )
  return (
    <main className="page">
      <Banner of="form"><h1>{t('Privacy')}</h1></Banner>
      <div className="privacy">
        <ul>
          {points().map(([title, texts, color, photo]) => card(title, color, photo, texts.map((text) => t(text)).join(' ')))}
          {ask && card('Questions?', '#0f5c6c', 'sun', <>{t('Write to')} <a href={ask.link}>{ask.name}</a></>)}
        </ul>
        <a className="secondary" href="/">{t('Back to Dimmer')}</a>
      </div>
    </main>
  )
}
