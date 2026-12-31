import { useEffect, useRef, useState } from 'react'
import { ApiError, api, exportAll, messageOf, type Me } from '../lib/api'
import { disableReminders, renewReminders } from '../lib/push'
import { linkChanged } from '../lib/saved'
import { saveFile } from '../lib/save'
import { t } from '../lib/words'
import { Banner } from './Banner'
import { CalendarLink } from './CalendarLink'
import { InstallSettings } from './InstallApp'
import { Language } from './Language'
import { Reminders } from './Reminders'
import { RestoreLink } from './RestoreLink'

const TIMES = [['07:00', 'Morning'], ['12:00', 'Midday'], ['19:30', 'Evening'], ['21:00', 'Night']] as const

/** onLeft comes after signing out or deleting the account, onNewLink after the old restore link stopped working. */
export function Settings({ me, reload, onNewLink, onLeft }: { me: Me; reload: () => Promise<void>; onNewLink: () => void; onLeft: () => void }) {
  const { pushKey } = me
  const [time, setTime] = useState(me.remindAt)
  const [link, setLink] = useState('')
  const [calendar, setCalendar] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [asking, setAsking] = useState<'out' | 'delete'>()
  const [turns, setTurns] = useState(0) // looks again whether reminders are on

  // The answer floats over the page, so it leaves by itself. A problem stays longer.
  useEffect(() => {
    if (!status && !error) return
    const timer = setTimeout(() => { setStatus(''); setError('') }, error ? 12_000 : 6_000)
    return () => clearTimeout(timer)
  }, [status, error])

  async function run(action: () => Promise<string>) {
    setStatus('')
    setError('')
    try {
      setStatus(await action())
    } catch (e) {
      setError(messageOf(e))
    }
  }

  const makeLink = () => run(async () => {
    setLink((await api.newRestoreLink()).restore)
    linkChanged()
    onNewLink()
    return ''
  })
  const signOutOthers = () => run(async () => {
    setLink((await api.signOutOthers()).restore)
    linkChanged()
    onNewLink()
    setCalendar('')
    await reload()
    return t('Other phones are signed out, and the old link is off. Here is your new one.')
  })
  const makeCalendar = () => run(async () => {
    setCalendar((await api.newCalendarLink()).calendar)
    await reload()
    return ''
  })
  const endCalendar = () => run(async () => {
    await api.endCalendarLink()
    setCalendar('')
    await reload()
    return t('The calendar link is off. Remove the calendar in your calendar app as well.')
  })
  const turnOff = () => run(async () => {
    await disableReminders()
    setTurns(turns + 1)
    return t('Reminders are off for this phone.')
  })
  const download = () => run(async () => {
    saveFile(await exportAll(), 'dimmer.zip')
    return t('Saved as dimmer.zip in your downloads.')
  })
  const leave = (how: () => Promise<void>) => run(async () => {
    await disableReminders().catch(() => {}) // the server forgets them as well once the account is gone
    await how()
    onLeft()
    return ''
  })
  const sent = useRef(me.remindAt) // so Enter and leaving the field save it once
  const pickTime = (value: string) => {
    setTime(value)
    sent.current = value
    void run(async () => {
      if (!value) return t('Pick a time.')
      await api.setPreferences(value, me.boardLines).catch((e: unknown) => { sent.current = me.remindAt; throw e })
      await reload()
      return t('Your daily step comes at {time}.', { time: value })
    })
  }

  const saveTime = () => { if (time && time !== sent.current) pickTime(time) }

  const test = () => run(async () => {
    try {
      await api.testPush()
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 409)) throw e
      await renewReminders(pushKey) // the old subscription is dead; get a new one
      await api.testPush()
    }
    return t('Sent. Close Dimmer and try both buttons on the notification.')
  })

  return (
    <>
    <Banner of="settings"><h1>{t('Settings')}</h1></Banner>
    <div className="settings">
      <div className="told">
        <p role="status">{status}</p>
        {error && <p role="alert">{error}</p>}
      </div>
      <section className="stack panel">
        <h2>{t('Reminders')}</h2>
        <Reminders key={turns} pushKey={pushKey}>
          <p>{t('Reminders are on for this phone.')}</p>
          <button className="secondary" onClick={test}>{t('Send a test notification')}</button>
          <button className="plain" onClick={turnOff}>{t('Turn off reminders')}</button>
        </Reminders>
        <p>{t('One time for everything. Dimmer picks the days and the step, by your priorities.')}</p>
        <div className="row" role="group" aria-label={t('Time of the daily step')}>
          {TIMES.map(([value, name]) => <button key={value} className="word" aria-pressed={time === value} onClick={() => pickTime(value)}>{t(name)}, {value}</button>)}
        </div>
        <label className="field">{t('Another time')}<input type="time" value={time} onChange={(e) => setTime(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveTime() }} onBlur={saveTime} /></label>
      </section>
      <section className="stack panel">
        <h2>{t('Language')}</h2>
        <Language onPick={(code) => run(async () => { await api.setLanguage(code); await reload(); return '' })} />
      </section>
      <CalendarLink on={me.calendar || calendar !== ''} link={calendar} onMake={makeCalendar} onEnd={endCalendar} />
      <InstallSettings />
      <section className="stack panel">
        <h2>{t('Move to another phone')}</h2>
        <p>{t('A restore link opens your board on another phone. Anyone who has it can open your board, so keep it private. A new link turns off the old one, but phones that already opened it stay signed in.')}</p>
        {link && <RestoreLink key={link} token={link} />}
        <button className="secondary" onClick={makeLink}>{link ? t('Make a new link') : t('Make a restore link')}</button>
        <p>{t('Lost a phone, or shared a link by mistake? This also turns off your calendar link. A phone without a connection keeps showing the last board until it goes online.')}</p>
        <button className="secondary" onClick={signOutOthers}>{t('Sign out other phones')}</button>
      </section>
      <section className="stack panel">
        <h2>{t('Your data')}</h2>
        <p>{t('Download your goals, steps, notes, check-ins and photos as one file.')}</p>
        <button className="secondary" onClick={download}>{t('Download everything')}</button>
        <a href="/privacy">{t('What Dimmer saves')}</a>
      </section>
      <section className="stack panel">
        <h2>{t('Leave')}</h2>
        {asking !== 'out' && <button className="secondary" onClick={() => setAsking('out')}>{t('Sign out on this phone')}</button>}
        {asking === 'out' && (
          <div className="notice stack">
            <p>{t('You need your restore link to come back. Is it saved?')}</p>
            <button className="primary" onClick={() => void leave(api.signOut)}>{t('Yes, sign out')}</button>
            <button className="secondary" onClick={() => setAsking(undefined)}>{t('Cancel')}</button>
          </div>
        )}
        {asking !== 'delete' && <button className="plain" onClick={() => setAsking('delete')}>{t('Delete my account')}</button>}
        {asking === 'delete' && (
          <div className="notice stack">
            <p>{t('This deletes your goals, photos and steps for good, on every phone. Nobody can bring them back.')}</p>
            <button className="primary" onClick={() => void leave(api.deleteAccount)}>{t('Yes, delete everything')}</button>
            <button className="secondary" onClick={() => setAsking(undefined)}>{t('Cancel')}</button>
          </div>
        )}
      </section>
    </div>
    </>
  )
}
