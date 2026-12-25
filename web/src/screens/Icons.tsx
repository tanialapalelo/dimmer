import type { ReactNode } from 'react'
import type { Level } from '../lib/api'

const Icon = ({ children }: { children: ReactNode }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">{children}</svg>

export const Check = () => <Icon><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>
export const Back = () => <Icon><path d="M15 5l-7 7 7 7" /></Icon>
export const Forward = () => <Icon><path d="M9 5l7 7-7 7" /></Icon>

const BARS: Record<Level, number> = { low: 1, medium: 2, full: 3 }

export function Battery({ level }: { level: Level }) {
  return (
    <Icon>
      <rect x="2" y="7" width="17" height="10" rx="2.5" />
      <path d="M22 11v2" />
      {[6, 10.5, 15].slice(0, BARS[level]).map((x) => <path key={x} d={`M${x} 10.5v3`} />)}
    </Icon>
  )
}

const TABS = {
  Today: <Icon><path d="M8 6h13M8 12h13M8 18h13M3 6l1 1 1.5-2M3 12l1 1 1.5-2M3 18l1 1 1.5-2" /></Icon>,
  Board: <Icon><rect x="3" y="4.5" width="18" height="16.5" rx="3" /><path d="M3 10h18M8 2.5v4M16 2.5v4" /></Icon>,
  Settings: <Icon><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></Icon>,
}

export const TabIcon = ({ name }: { name: keyof typeof TABS }) => TABS[name]
