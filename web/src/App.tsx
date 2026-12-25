import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, api, type Goal, type Me } from './lib/api'
import { refreshReminders } from './lib/push'
import { forgetBoard, saveBoard, savedBoard } from './lib/saved'
import { Board } from './screens/Board'
import { GoalForm } from './screens/GoalForm'
import { Join } from './screens/Join'
import { Restore } from './screens/Restore'
import { Settings } from './screens/Settings'
import { Today } from './screens/Today'

type Tab = 'Today' | 'Board' | 'Settings'
const TABS: Tab[] = ['Today', 'Board', 'Settings']

type State = { name: 'loading' } | { name: 'out' } | { name: 'unreachable' } | { name: 'in'; me: Me; goals: Goal[]; offline?: boolean }

function restoreToken(): string | null {
  return window.location.pathname === '/restore' && window.location.hash.length > 1 ? window.location.hash.slice(1) : null
}

/** What to show before the server answers: the board from the last visit, if any. */
function firstState(): State {
  const saved = restoreToken() ? null : savedBoard()
  return saved ? { name: 'in', ...saved } : { name: 'loading' }
}

async function readState(): Promise<State> {
  try {
    const me = await api.me()
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone
    // Follow the phone first: the server decides what "today" is from it.
    if (me.timezone !== here) await api.setTimezone(here).catch(() => {})
    return { name: 'in', me, goals: await api.goals() }
  } catch (error) {
    return { name: error instanceof ApiError && error.status === 401 ? 'out' : 'unreachable' }
  }
}

export function App() {
  const [state, setState] = useState<State>(firstState)
  const [tab, setTab] = useState<Tab>('Today')
  const [token, setToken] = useState(restoreToken)

  // Counts loads, so a slow older answer never covers a newer one.
  const latest = useRef(0)
  const show = useCallback((next: State, turn: number) => {
    if (turn !== latest.current) return
    // With a board already on screen, a failed refresh is no reason to hide it.
    setState((old) => (next.name === 'unreachable' && old.name === 'in' ? { ...old, offline: true } : next))
    if (next.name === 'out') forgetBoard()
    if (next.name === 'in') refreshReminders(next.me.pushKey).catch(() => {})
  }, [])
  const load = useCallback(() => {
    const turn = ++latest.current
    return readState().then((next) => show(next, turn))
  }, [show])

  const reload = useCallback(async () => {
    const turn = ++latest.current
    const goals = await api.goals()
    if (turn === latest.current) setState((old) => (old.name === 'in' ? { ...old, goals, offline: false } : old))
  }, [])

  useEffect(() => {
    // An offline board may be from before midnight; only the server's is saved.
    if (state.name === 'in' && !state.offline) saveBoard(state.me, state.goals)
  }, [state])

  useEffect(() => {
    if (token) return
    const turn = ++latest.current
    void readState().then((next) => show(next, turn))
    // Coming back to the app, or answering a notification, may have changed the board.
    const refresh = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', refresh)
    navigator.serviceWorker?.addEventListener('message', refresh)
    window.addEventListener('online', refresh)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      navigator.serviceWorker?.removeEventListener('message', refresh)
      window.removeEventListener('online', refresh)
    }
  }, [load, show, token])

  // Browsers don't always tell when the connection returns, and never when it
  // was the server that was away.
  const offline = state.name === 'in' && state.offline === true
  useEffect(() => {
    if (!offline) return
    const timer = setInterval(() => void load(), 10_000)
    return () => clearInterval(timer)
  }, [offline, load])

  if (token) {
    return <Restore token={token} onLeave={() => { window.history.replaceState(null, '', '/'); setToken(null) }} />
  }
  if (state.name === 'loading') return <main className="page" aria-busy="true" />
  if (state.name === 'out') return <Join onJoined={load} />
  if (state.name === 'unreachable') {
    return (
      <main className="page narrow">
        <h1>Dimmer</h1>
        <p role="alert">Dimmer can't be reached. Check your connection.</p>
        <button className="primary" onClick={() => void load()}>Try again</button>
      </main>
    )
  }

  const { me, goals } = state
  if (goals.length === 0) {
    return (
      <main className="page narrow">
        <GoalForm heading="Your first goal" onSaved={async () => { await reload(); setTab('Today') }} />
      </main>
    )
  }
  return (
    <>
      <main className="page">
        {offline && <p className="offline" role="status">No connection. You can look around, but changes won't be saved.</p>}
        {tab === 'Today' && <Today goals={goals} pushKey={me.pushKey} reload={reload} />}
        {tab === 'Board' && <Board goals={goals} reload={reload} />}
        {tab === 'Settings' && <Settings pushKey={me.pushKey} />}
      </main>
      <nav aria-label="Main">
        {TABS.map((name) => (
          <button key={name} aria-current={tab === name ? 'page' : undefined} onClick={() => setTab(name)}>{name}</button>
        ))}
      </nav>
    </>
  )
}
