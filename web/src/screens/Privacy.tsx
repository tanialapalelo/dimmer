import { ready } from '../lib/photos'
import { tinted } from '../lib/tinted'
import { t, type Text } from '../lib/words'
import { Banner } from './Banner'
import { Photo } from './Photo'

/** Five short points. People have a right to know each of them, so none can go. */
const POINTS: [Text, Text, string, string][] = [
  ['What is saved', 'Your goals, notes, photos and settings, with a copy on this device, a cookie that keeps you signed in, and for a short time your IP address in a technical log.', '#94405b', 'peony'],
  ['Who can see it', 'Only you, and anyone who has your restore link: they can open, change and delete your board. The person who runs this server could technically read it.', '#1f4a3c', 'arch'],
  ['What passes through others', 'Reminders and a calendar link go through other companies, and on some servers all traffic and backups do too. A plan from AI goes to Anthropic, only when you ask for one.', '#2c4a78', 'wing'],
  ['Take it along, or delete it', 'In Settings you can download or delete everything, and backups are gone after 30 days at most. If you lose both this device and your restore link, nobody can open or delete your board, and it stays saved.', '#5b2a5e', 'page'],
  ['Where to ask', 'Ask the person who runs this Dimmer.', '#0f5c6c', 'sun'],
]

/** Where to ask, if whoever runs this Dimmer filled it in. The server writes it into the page. */
function contact(): string | undefined {
  const link = document.querySelector<HTMLMetaElement>('meta[name="contact"]')?.content ?? ''
  return /^(https:\/\/|mailto:)/.test(link) ? link : undefined
}

export function Privacy() {
  const link = contact()
  return (
    <main className="page">
      <Banner of="form"><h1>{t('Privacy')}</h1></Banner>
      <div className="privacy">
        <ul>
          {POINTS.map(([title, text, color, photo], i) => (
            <li key={title} style={tinted(color)}>
              <Photo src={ready(photo)} width="(min-width: 1000px) 360px, 60vw" />
              <div>
                <h2>{t(title)}</h2>
                <p>{link && i === POINTS.length - 1 ? <a href={link}>{t('Write to the person who runs this Dimmer.')}</a> : t(text)}</p>
              </div>
            </li>
          ))}
        </ul>
        <a className="secondary" href="/">{t('Back to Dimmer')}</a>
      </div>
    </main>
  )
}
