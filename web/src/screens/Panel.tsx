import type { ReactNode } from 'react'
import { ready } from '../lib/photos'
import { tinted } from '../lib/tinted'
import { Photo } from './Photo'

/** Every part of Settings and the pages like it has a color and a photo, so it is found at a glance. */
const LOOKS = {
  reminders: ['#0f5c6c', 'sun'],
  language: ['#5b2a5e', 'page'],
  calendar: ['#2c4a78', 'desk'],
  install: ['#4d5a1f', 'latte'],
  link: ['#1f4a3c', 'arch'],
  data: ['#94405b', 'peony'],
  leave: ['#3d3338', 'night'],
  away: ['#2c4a78', 'wing'],
}

export function Panel({ look, title, children }: { look: keyof typeof LOOKS; title: string; children: ReactNode }) {
  const [color, photo] = LOOKS[look] as [string, string]
  return (
    <section className="panel" style={tinted(color)}>
      <header><Photo src={ready(photo)} width="(min-width: 1000px) 340px, 55vw" loading="lazy" /><h2>{title}</h2></header>
      <div className="stack">{children}</div>
    </section>
  )
}
