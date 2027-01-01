import { t } from '../lib/words'
import { CopyLink } from './CopyLink'
import { Panel } from './Panel'

/** The planned steps in the calendar app someone already uses. link is only known right after it was made. */
export function CalendarLink({ on, link, time, onMake, onEnd }: { on: boolean; link: string; time: string; onMake: () => void; onEnd: () => void }) {
  const address = `${window.location.origin}/api/calendar/${link}.ics`
  return (
    <Panel look="calendar" title={t('In your own calendar')}>
      <p>{t('See your planned steps in Google Calendar, Apple Calendar or Outlook, four weeks ahead. What you change in Dimmer follows there by itself, usually within a day. What you change in that calendar does not come back to Dimmer.')}</p>
      <p>{t('The times only show an order. The first step of a day is at your reminder time, {time}, and each next one is half an hour later, the most important goal first. Do them whenever it suits you.', { time })}</p>
      {link && (
        <>
          <CopyLink key={link} label={t('Your calendar link')} link={address} />
          <p className="soft">{t('Google Calendar, on a computer: next to Other calendars choose +, then From URL, and paste the link.')}</p>
          {/* No webcal: link, because it may ask for the secret address without encryption first */}
          <p className="soft">{t('Apple Calendar, on a Mac: File, New Calendar Subscription. On an iPhone: Calendars, Add Calendar, Add Subscription Calendar. Then paste the link.')}</p>
        </>
      )}
      {on && !link && <p>{t('A calendar link is on. For another calendar, make a new link; the old one stops.')}</p>}
      <p className="soft">{t('Anyone with this link can read the names of your goals and your planned steps, so keep it private.')}</p>
      <button className="secondary" onClick={onMake}>{on ? t('Make a new calendar link') : t('Make a calendar link')}</button>
      {on && <button className="plain" onClick={onEnd}>{t('Turn off the calendar link')}</button>}
    </Panel>
  )
}
