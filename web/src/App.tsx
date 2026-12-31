import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { sendWaiting } from './lib/arrangement'
import { ApiError, api, type Arranged, type Goal, type Level, type Me, type Todo } from './lib/api'
import { pictureOf, picturesOf } from './lib/photos'
import { screenOf, visit } from './lib/count'
import { withAmount } from './lib/progress'
import { refreshReminders } from './lib/push'
import { forgetBoard, keepNewLink, linkChanged, linkUnsaved, newLink, nextDay, onLinkChanged, saveBoard, savedBoard, setLinkUnsaved, today } from './lib/saved'
import { dropTimer, timerNow } from './lib/timer'
import { useView, type Tab } from './lib/view'
import { language, onLanguage, setLanguage, t } from './lib/words'
import { Board } from './screens/Board'
import { Focus } from './screens/Focus'
import { GoalForm } from './screens/GoalForm'
import { Goals } from './screens/Goals'
import { Join } from './screens/Join'
import { KeepLink } from './screens/KeepLink'
import { Privacy } from './screens/Privacy'
import { Safe } from './screens/Safe'
import { Back, Gear } from './screens/Icons'
import { Restore } from './screens/Restore'
import { Review } from './screens/Review'
import { Settings } from './screens/Settings'
import { Templates } from './screens/Templates'
import { Today } from './screens/Today'

const TABS: Tab[] = ['Today', 'Goals', 'Board'] // Settings has a button of its own

type State = { name: 'loading' } | { name: 'out' } | { name: 'unreachable' } | In

/** date is the day doneToday is about; link is set while the server hasn't confirmed the goals. */
interface In { name: 'in'; me: Me; goals: Goal[]; todos: Todo[]; board: Arranged; date: string; link?: 'checking' | 'offline' }

function restoreToken(): string | null {
  return window.location.pathname === '/restore' && window.location.hash.length > 1 ? window.location.hash.slice(1) : null
}

/** What to show before the server answers: the board from the last visit, if any. */
function firstState(): State {
  const saved = restoreToken() ? null : savedBoard()
  return saved ? { name: 'in', ...saved, date: today(), link: 'checking' } : { name: 'loading' }
}

async function readState(): Promise<State> {
  try {
    const me = await api.me()
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone
    // Follow the phone first: the server decides what "today" is from it.
    if (me.timezone !== here) await api.setTimezone(here).catch(() => {})
    await sendWaiting() // a change that couldn't be saved before
    const [goals, todos, board] = await Promise.all([api.goals(), api.todos(), api.board()])
    return { name: 'in', me, goals, todos, board, date: today() }
  } catch (error) {
    return { name: error instanceof ApiError && error.status === 401 ? 'out' : 'unreachable' }
  }
}

export function App() {
  useSyncExternalStore(onLanguage, language) // every text on screen changes with it
  useEffect(() => { if (window.location.pathname === '/privacy') visit('/privacy') }, [])
  return <Safe>{window.location.pathname === '/privacy' ? <Privacy /> : <Dimmer />}</Safe>
}

function Dimmer() {
  const [state, setState] = useState<State>(firstState)
  const { view, go, back } = useView()
  // Keeps the first form open until its photo is saved too, even if a refresh already sees the goal.
  const [starting, setStarting] = useState(false)
  const [token, setToken] = useState(restoreToken)
  const [fresh, setFresh] = useState(newLink) // the restore link of a board that was just made
  const [later, setLater] = useState(false) // asked for its link, and said not now
  const [own, setOwn] = useState(false) // writing the first goal instead of picking one
  const [ownTitle, setOwnTitle] = useState('') // what they searched for, when no idea had it
  const [picking, setPicking] = useState(false) // keeps the ideas open until all picked goals are saved

  // Counts loads, so a slow older answer never covers a newer one.
  const latest = useRef(0)
  const shown = useRef(0)
  const show = useCallback((next: State, turn: number) => {
    if (turn < shown.current) return
    shown.current = turn
    // With a board already on screen, a failed refresh is no reason to hide it.
    setState((old) => (next.name === 'unreachable' && old.name === 'in' ? { ...old, link: 'offline' } : next))
    if (next.name === 'out') { forgetBoard(); setFresh(undefined) }
    if (next.name === 'in') {
      setLanguage(next.me.language)
      refreshReminders(next.me.pushKey).catch(() => {})
    }
  }, [])
  const load = useCallback(() => {
    const turn = ++latest.current
    setState((old) => (old.name === 'in' && old.date !== today() ? { ...nextDay(old), date: today(), link: 'checking' } : old))
    return readState().then((next) => show(next, turn))
  }, [show])

  const reload = useCallback(async () => {
    const turn = ++latest.current
    const [goals, todos] = await Promise.all([api.goals(), api.todos()])
    if (turn < shown.current) return
    shown.current = turn
    setState((old) => (old.name === 'in' ? { ...old, goals, todos, date: today(), link: undefined } : old))
  }, [])

  /** Shows what was just changed, and ignores answers still on their way, which don't know it. */
  const change = useCallback((by: (old: In) => Partial<In>) => {
    shown.current = ++latest.current
    setState((old) => (old.name === 'in' ? { ...old, ...by(old) } : old))
  }, [])

  // The server has saved this change, so show it now; loading the goals again may be slow or fail.
  const saved = useCallback((by: (old: In) => Partial<In>) => {
    change(by)
    reload().catch((error) => {
      if (error instanceof ApiError && error.status === 0) setState((old) => (old.name === 'in' ? { ...old, link: 'offline' } : old))
    })
  }, [change, reload])

  const stepSaved = (id: string, done: boolean, step: string, level: Level | '' = '') => {
    if (done && timerNow()?.goalId === id) dropTimer()
    saved((old) => ({
      goals: old.goals.map((g) => (g.id === id && g.doneToday !== done ? { ...g, doneToday: done, doneStep: done ? step : '', doneLevel: done ? level : '', steps: g.steps + (done ? 1 : -1) } : g)),
    }))
  }

  // Shown from here, so a slow or lost answer never looks like an amount that has to be typed again.
  const amountSaved = (id: string, value: number, day?: string) => saved((old) => ({ goals: old.goals.map((g) => (g.id === id ? withAmount(g, value, day) : g)) }))

  // A note that was saved just after midnight is about the day before.
  const noteSaved = (id: string, note: string, day: string) => saved((old) => ({ goals: old.goals.map((g) => (g.id === id && day === old.date ? { ...g, note } : g)) }))

  // A step that is done or gone, here or on another phone, has no timer page to come back to.
  const focus = state.name === 'in' && view.tab === 'Today' ? view.focus : undefined
  const over = focus !== undefined && state.name === 'in' && !state.goals.some((g) => g.id === focus && !g.doneToday)
  useEffect(() => {
    if (!over) return
    if (timerNow()?.goalId === focus) dropTimer()
    back({ tab: 'Today', focus })
  }, [over, focus, back])

  const screen = token ? '/restore' : state.name === 'out' ? '/welcome' : state.name !== 'in' ? undefined : state.goals.length === 0 && view.tab !== 'Settings' ? '/choose-goals' : screenOf(view)
  useEffect(() => { if (screen) visit(screen) }, [screen])

  useEffect(() => onLinkChanged(() => { keepNewLink(); setFresh(undefined) }), [])

  // The long title is for people who don't know Dimmer yet.
  const known = state.name === 'in'
  useEffect(() => { if (known) document.title = 'Dimmer' }, [known])

  useEffect(() => {
    if (state.name === 'in' && !state.link) saveBoard(state)
  }, [state])

  useEffect(() => {
    if (token) return
    const turn = ++latest.current
    void readState().then((next) => show(next, turn))
    // Coming back to the app, or answering a notification, may have changed the board.
    const refresh = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', refresh)
    const hear = (event: MessageEvent) => { if (event.data === 'today') go({ tab: 'Today' }); if (event.data === 'review') go({ tab: 'Goals', progress: true }); refresh() }
    navigator.serviceWorker?.addEventListener('message', hear)
    window.addEventListener('online', refresh)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      navigator.serviceWorker?.removeEventListener('message', hear)
      window.removeEventListener('online', refresh)
    }
  }, [go, load, show, token])

  // An app left open starts the new day by itself.
  useEffect(() => {
    if (token) return
    let timer: ReturnType<typeof setTimeout>
    const waitForMidnight = () => {
      const now = new Date()
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      timer = setTimeout(() => { void load(); waitForMidnight() }, midnight.getTime() - now.getTime() + 1000)
    }
    waitForMidnight()
    return () => clearTimeout(timer)
  }, [load, token])

  // Browsers don't always tell when the connection returns, and never when it
  // was the server that was away.
  const offline = state.name === 'in' && state.link === 'offline'
  const unsure = state.name === 'in' && state.link !== undefined // also when a change made the app ignore the first answer
  useEffect(() => {
    if (!unsure) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const tryLater = () => {
      timer = setTimeout(async () => {
        if (document.visibilityState === 'visible') await load() // may be slow: never start a second one
        if (!stopped) tryLater()
      }, 10_000)
    }
    tryLater()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [unsure, load])

  if (token) {
    return <Restore token={token} onLeave={() => { window.history.replaceState(null, '', '/'); setFresh(newLink()); setToken(null) }} />
  }
  if (state.name === 'loading') return <main className="page" aria-busy="true" />
  if (state.name === 'out') return <Join onJoined={(restore) => {
    shown.current = ++latest.current // an answer from before joining would say there is no board
    linkChanged()
    keepNewLink(restore)
    setLinkUnsaved(restore !== undefined)
    setLater(false)
    setFresh(restore)
    return load()
  }} />
  if (state.name === 'unreachable') {
    return (
      <main className="page narrow stack">
        <h1>Dimmer</h1>
        <p role="alert">{t("Dimmer can't be reached. Check your connection.")}</p>
        <button className="primary" onClick={() => void load()}>{t('Try again')}</button>
      </main>
    )
  }

  const { me, goals, todos, board } = state
  // Once there is a board to lose, and not while its goals are still being saved.
  // Closing the app forgets the link itself, so then it offers to make another.
  if ((fresh || (linkUnsaved() && !later)) && goals.length > 0 && !starting && !picking) {
    const goOn = () => { keepNewLink(); setFresh(undefined); window.scrollTo(0, 0) }
    return <KeepLink token={fresh} pushKey={me.pushKey} remindAt={me.remindAt} onDone={() => { setLinkUnsaved(false); goOn() }} onLater={() => { setLater(true); goOn() }}
      onMake={async () => {
        if (!linkUnsaved()) return goOn() // another tab was first: a new link would break the one saved there
        const { restore } = await api.newRestoreLink()
        linkChanged()
        keepNewLink(restore)
        setLinkUnsaved(true)
        setFresh(restore)
      }} />
  }
  const settings = <Settings me={me} reload={load} onNewLink={() => setFresh(undefined)} onLeft={() => {
    shown.current = ++latest.current // the old board may still be on its way
    forgetBoard()
    setState({ name: 'out' })
    setOwn(false)
    go({ tab: 'Today' })
  }} />
  const backButton = <button className="gear back" aria-label={t('Back')} onClick={() => back()}><Back /></button>
  const gear = <button className="gear" aria-label={t('Settings')} onClick={() => go({ tab: 'Settings' })}><Gear /></button>
  const choosing = view.tab === 'Goals' && view.form === 'choose'
  if ((goals.length === 0 && !own && !starting) || picking || choosing) {
    // Leaving, or a new restore link, has to work without a goal too.
    if (view.tab === 'Settings' && !picking) return <main className="page">{backButton}{settings}</main>
    return (
      <main className="page">
        {goals.length > 0 && !picking && view.making === undefined && backButton}
        {goals.length === 0 && !picking && view.making === undefined && gear}
        <Templates
          goals={goals} breakUntil={me.breakUntil} at={view.making} onAt={(making) => go({ ...view, making })} onBack={() => back()}
          onStart={() => setPicking(true)}
          onFailed={(some) => { if (goals.length > 0 || !some) setPicking(false) }}
          onOwn={(title) => { setPicking(false); setOwnTitle(title); if (goals.length > 0) return go({ tab: 'Goals', form: 'new' }, true); setOwn(true); window.scrollTo(0, 0) }}
          onSaved={async () => { go(choosing ? { tab: 'Goals' } : { tab: 'Board' }); await reload(); setPicking(false) }}
        />
      </main>
    )
  }
  if (goals.length === 0 || starting) {
    return (
      <main className="page" onSubmit={() => setStarting(true)}>
        <GoalForm heading={t('Your first goal')} title={ownTitle} ai={me.ai} goals={[]} breakUntil="" onCancel={() => { setOwn(false); setStarting(false); reload().catch(() => {}) }} onSaved={async () => { await reload(); setStarting(false); go({ tab: 'Today' }) }} />
      </main>
    )
  }
  const { tab } = view
  const focused = tab === 'Today' ? goals.find((g) => g.id === view.focus && !g.doneToday) : undefined
  const switchTo = (to: 'plan' | 'progress') => go({ tab: 'Goals', progress: to === 'progress' })
  return (
    <>
      {offline && <p className="offline" role="status">{t("No connection. You can look around, but changes won't be saved.")}</p>}
      <main className="page">
        {(tab !== 'Today' || focused) && backButton}
        {tab !== 'Settings' && !focused && gear}
        {focused && <Focus key={focused.id} goal={focused} picture={pictureOf(focused, picturesOf(goals))} disabled={state.link === 'checking'} onDone={(step, today) => { if (today) return stepSaved(focused.id, true, step); back(view); saved(() => ({})) }} onLeave={() => back(view)} />}
        {tab === 'Today' && !focused && <Today key={state.date} goals={goals} todos={todos} link={state.link} pushKey={me.pushKey} onStep={stepSaved} onAmount={amountSaved} onNote={noteSaved} onFocus={(id) => go({ tab: 'Today', focus: id })} onTodos={(change) => saved((old) => ({ todos: change(old.todos) }))} reload={reload} onReview={() => switchTo('progress')} breakUntil={me.breakUntil} asksPace={me.asksPace ?? false} onBreak={load} />}
        {tab === 'Board' && <Board goals={goals} me={me} board={board} checking={state.link === 'checking'} arranging={view.arrange ?? false} sharing={view.share === true} onArrange={(how) => go({ tab: 'Board', arrange: how })} onChange={change} onDone={() => back(view)} opened={view.open} onPin={(id) => go({ tab: 'Board', open: id })} onGoal={(id) => go({ tab: 'Goals', open: id })} onShare={() => go({ tab: 'Board', share: true })} />}
        {tab === 'Goals' && !view.progress && <Goals goals={goals} title={ownTitle} ai={me.ai} checking={state.link === 'checking'} openId={view.open} form={view.form} reload={reload} onSwitch={switchTo} onForm={(form) => go({ tab: 'Goals', form })} onBack={() => back(view)} breakUntil={me.breakUntil} onBreak={load} />}
        {tab === 'Goals' && view.progress && <Review goals={goals} onSwitch={switchTo} onEdit={(id) => go({ tab: 'Goals', form: id })} />}
        {tab === 'Settings' && settings}
      </main>
      <nav aria-label={t('Main')}>
        {TABS.map((name) => (
          <button key={name} aria-current={tab === name ? 'page' : undefined} onClick={() => go({ tab: name })}>{t(name)}</button>
        ))}
      </nav>
    </>
  )
}
