import type { ReactNode } from 'react'
import type { Idea } from '../lib/ideas'
import { HEART } from '../lib/poster'

const Icon = ({ children }: { children: ReactNode }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">{children}</svg>

export const Check = () => <Icon><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>
export const Gear = () => <Icon><path d="M4 7h9m5 0h2M4 17h2m5 0h9M15.5 4.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zm-7 10a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z" /></Icon>
export const Close = () => <Icon><path d="M7 7l10 10M17 7L7 17" /></Icon>
export const Down = () => <Icon><path d="M6 9.5l6 6 6-6" /></Icon>
export const Days = () => <Icon><path d="M6 5.5h12a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7.500a2 2 0 0 1 2-2zM4 10h16M8.500 3.500v4M15.500 3.500v4" /></Icon>
export const Back = () => <Icon><path d="M15 5l-7 7 7 7" /></Icon>
export const Forward = () => <Icon><path d="M9 5l7 7-7 7" /></Icon>

export const Mix = () => <Icon><path d="M3 7h4c5 0 5 10 10 10h4m-3-3l3 3-3 3M3 17h4c1.700 0 2.800-1.100 3.600-2.600M14 9.200C14.800 8 15.700 7 17 7h4m-3-3l3 3-3 3" /></Icon>
export const Move = () => <Icon><path d="M12 3v18M3 12h18M9.500 5.500L12 3l2.500 2.500M9.500 18.500L12 21l2.500-2.500M5.500 9.500L3 12l2.500 2.500M18.500 9.500L21 12l-2.500 2.500" /></Icon>
export const Pencil = () => <Icon><path d="M5 19l1-4L16.500 4.500l3 3L9 18l-4 1zM14 7l3 3" /></Icon>
export const Up = () => <Icon><path d="M12 15V4m-4.500 4L12 3.500 16.500 8M5 12v7.500h14V12" /></Icon>

const DRAWN: Record<Idea['icon'], string> = {
  heart: HEART,
  bow: 'M17 9C12 2 4 3 5 8s8 4 12 1c4 3 11 4 12-1S22 2 17 9zm0 0c-2 5-4 9-8 14m8-14c2 5 4 9 8 14',
  sun: 'M4 20h26M9 20a8 8 0 0 1 16 0M17 3v5M6 8l3 3M28 8l-3 3',
  wave: 'M3 8c4-4 5 4 9 0s5 4 9 0 5 4 9 0M3 15c4-4 5 4 9 0s5 4 9 0 5 4 9 0M7 22c4-4 5 4 9 0s5 4 9 0',
  up: 'M4 21l8-8 5 4L29 5m-7 0h7v7',
  book: 'M17 7C13 4 8 4 4 5v15c4-1 9-1 13 2 4-3 9-3 13-2V5c-4-1-9-1-13 2zm0 0v15',
}

/** A small drawing under a sentence on the board. */
export const Drawn = ({ name }: { name: Idea['icon'] }) => <svg className="pen" viewBox="0 0 34 26" aria-hidden="true"><path d={DRAWN[name]} /></svg>

/** A light that is half on, as in the icon. */
export const Flourish = () => (
  <svg className="pen flourish" viewBox="0 0 170 22" aria-hidden="true"><path d="M4 11h62M104 11h62M76 11a9 9 0 0 0 18 0zM76 11a9 9 0 0 1 18 0" /></svg>
)
