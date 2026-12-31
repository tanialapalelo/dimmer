import { useCallback, useEffect, useState } from 'react'
import { move } from './motion'
import type { Making } from '../screens/Templates'

export type Tab = 'Today' | 'Goals' | 'Board' | 'Settings'

/** What is on screen. Each one is a step in the browser's history, so the phone's back button works. */
export interface View {
  tab: Tab
  open?: string // Goals: a goal to show; Board: the picture that is opened
  focus?: string // Today: the goal to work on with a timer
  form?: string // Goals: the goal to change, "new" to write one, or "choose" to pick one
  making?: Making // while choosing goals: the question or the plan
  progress?: boolean // Goals: am I closer?
  share?: boolean // Board: as one picture
  arrange?: boolean | 'words' // Board: move things around, or start with writing
}

const HOME: View = { tab: 'Today' }
const REVIEW: View = { tab: 'Goals', progress: true }
const asked = () => window.location.hash === '#review'

interface Entry { view?: View; depth?: number }
const entry = () => (window.history.state ?? {}) as Entry
const same = (a: View, b: View) => a.tab === b.tab && a.open === b.open && a.focus === b.focus && a.form === b.form && a.making === b.making && !a.progress === !b.progress && !a.share === !b.share && !a.arrange === !b.arrange

export function useView() {
  const [view, setView] = useState<View>(() => (asked() ? REVIEW : HOME))

  useEffect(() => {
    const review = asked()
    // A fresh start is Today, unless the weekly message was tapped. Today is behind it then.
    window.history.replaceState({ view: HOME, depth: 0 }, '', review ? '/' : undefined)
    if (review) window.history.pushState({ view: REVIEW, depth: 1 }, '')
    const back = (event: PopStateEvent) => setView((event.state as Entry | null)?.view ?? HOME)
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])

  /** Shows something else. With instead it takes the place of what is on screen, so going back skips that. */
  const go = useCallback((next: View, instead = false) => {
    const now = entry()
    if (same(now.view ?? HOME, next)) return window.scrollTo({ top: 0, behavior: 'smooth' })
    if (instead) window.history.replaceState({ ...now, view: next }, '')
    else window.history.pushState({ view: next, depth: (now.depth ?? 0) + 1 }, '')
    const change = () => { setView(next); window.scrollTo(0, 0) }
    // Only a picture grows into its page: the browser ignores taps on what is moving, and the menu has to answer at once.
    // It starts a moment later, and by then someone may have gone elsewhere.
    if (next.tab === 'Board' && next.open) move(() => { if (same(entry().view ?? HOME, next)) change() })
    else change()
  }, [])
  /** Goes back. With from it only leaves that view, so a slow answer never undoes where someone went meanwhile. */
  const back = useCallback((from?: View) => {
    if (from && !same(entry().view ?? HOME, from)) return
    if (entry().depth) return window.history.back()
    window.history.replaceState({ view: HOME, depth: 0 }, '')
    setView(HOME)
  }, [])
  return { view, go, back }
}
