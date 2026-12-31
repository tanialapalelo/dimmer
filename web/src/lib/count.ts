import type { Kind, Level } from './api'
import type { View } from './view'

/*
 * Counts how Dimmer is used, in an Umami of whoever runs it. Everything that
 * can be sent is written out in this file: screens, events, and answers from a
 * fixed list. Goals, notes, amounts, photos and links have no type here, so
 * sending one does not compile.
 *
 * Umami's own script is not used, so it can't read the page either. The counts
 * go to /count on our own address, and the web server passes them on.
 */
export type Screen = '/welcome' | '/restore' | '/privacy' | '/choose-goals' | '/today' | '/timer' | '/goals' | '/goal-form' | '/progress' | '/board' | '/arrange' | '/share' | '/settings'

export interface Events {
  'app-opened': { as: 'installed app' | 'browser' }
  'app-installed': undefined
  'board-started': undefined
  'board-restored': undefined
  'board-deleted': undefined
  'goal-added': { kind: Kind }
  'step-done': { energy: Level }
  'amount-added': undefined
  'step-put-off': undefined
  'todo-added': undefined
  'reminders-on': undefined
  'calendar-link-made': undefined
  'picture-shared': undefined
  /** The page failed: only what kind of error, never its text. */
  'page-failed': { kind: string }
}

let website = ''
let last: Screen | undefined

const refused = () => navigator.doNotTrack === '1' || (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl === true
/** The website in Umami, which the server wrote into the page; empty counts nothing. */
export const countId = () => document.querySelector<HTMLMetaElement>('meta[name="count"]')?.content ?? ''

function send(screen: string, name?: string, data?: object) {
  if (!website) return
  const from = document.referrer && new URL(document.referrer).origin
  const payload = {
    website, hostname: location.hostname, language: navigator.language, screen: `${window.screen.width}x${window.screen.height}`, title: '', url: screen,
    referrer: from === location.origin ? '' : from, ...(name && { name }), ...(data && { data }),
  }
  void fetch('/count', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'event', payload }), keepalive: true, credentials: 'omit' }).catch(() => {})
}

/** Another screen was opened. The same one twice in a row counts once. */
export function visit(screen: Screen) {
  if (screen === last) return
  last = screen
  send(screen)
}

export function count<E extends keyof Events>(name: E, ...data: Events[E] extends undefined ? [] : [Events[E]]) {
  send(last ?? '/', name, data[0])
}

/** The name of what is on screen, without which goal it is about. */
export function screenOf(view: View): Screen {
  if (view.tab === 'Today') return view.focus ? '/timer' : '/today'
  if (view.tab === 'Board') return view.share ? '/share' : view.arrange ? '/arrange' : '/board'
  if (view.tab === 'Settings') return '/settings'
  if (view.form) return view.form === 'choose' ? '/choose-goals' : '/goal-form'
  return view.progress ? '/progress' : '/goals'
}

/** Call once at start. A browser that asks not to be tracked is not counted. */
export function startCounting(): void {
  website = refused() ? '' : countId()
  if (!website) return
  count('app-opened', { as: matchMedia('(display-mode: standalone)').matches ? 'installed app' : 'browser' })
  addEventListener('appinstalled', () => count('app-installed'))
  const failed = (error: unknown) => count('page-failed', { kind: error instanceof Error ? error.constructor.name : 'other' })
  addEventListener('error', (event) => failed(event.error))
  addEventListener('unhandledrejection', (event) => failed(event.reason))
}
