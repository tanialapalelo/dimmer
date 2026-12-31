import { t, type Text } from '../lib/words'
import { Banner } from './Banner'
import { Panel } from './Panel'

const LOOKS = ['data', 'link', 'away', 'leave'] as const
const PARTS: [Text, Text[]][] = [
  ['What Dimmer saves', [
    'Your goals, steps, notes, to-dos, check-ins, breaks, sentences and photos, and your time zone, language and reminder time. No name, email or phone number.',
    'With reminders on: the address your browser gave for them, and which reminders were sent and answered.',
    'Photos are made smaller on your phone first. The place where they were taken is removed before they are sent.',
    'One cookie keeps you signed in. There are no ads and no trackers.',
    'The server keeps technical logs for a short time. They can include your IP address.',
  ]],
  ['Who can see it', [
    'Nobody else who uses Dimmer. The person who runs this Dimmer looks after the server and could technically read what is saved there, so leave out what you would not tell them.',
    'Anyone who has your restore link can open your board.',
    'Anyone who has your calendar link can read the names of your goals and your planned steps, and nothing else. It is off until you make one.',
  ]],
  ['What goes to other companies', [
    'Everything you send can pass through a company that protects the server, such as Cloudflare. Backups can be kept with a storage company.',
    'Reminders travel through the notification service of your browser, such as Google, Apple or Mozilla. Their text is encrypted on the way.',
    'With a calendar link: the company of the calendar you put it in, such as Google, reads the names of your goals and your planned steps.',
    'If this Dimmer has AI, the name of a goal, its date and times a week go to Claude, made by Anthropic. That only happens when you tap the button for it.',
  ]],
  ['Taking it along, or leaving', [
    'In Settings you can download everything, or delete your account. Deleting takes away your goals, photos and steps at once. Backups may keep them for up to 30 days more.',
  ]],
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
      <Banner of="settings"><h1>{t('Privacy')}</h1></Banner>
      <div className="settings">
        {PARTS.map(([title, texts], i) => <Panel key={title} look={LOOKS[i]!} title={t(title)}>{texts.map((text) => <p key={text}>{t(text)}</p>)}</Panel>)}
        {link && <Panel look="reminders" title={t('Questions')}><p><a href={link}>{t('Write to the person who runs this Dimmer')}</a></p></Panel>}
        <a className="secondary" href="/">{t('Back to Dimmer')}</a>
      </div>
    </main>
  )
}
