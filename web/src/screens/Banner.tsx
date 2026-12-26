import type { ReactNode } from 'react'
import { ready } from '../lib/photos'

const PHOTOS = {
  today: ['sun', 'peony', 'latte', 'cove', 'page', 'night'],
  join: ['arch', 'peony', 'latte', 'night', 'wing', 'page'],
  goals: ['view', 'roses', 'desk', 'wing', 'rose', 'cocoa'],
  review: ['window', 'satin', 'page', 'dusk', 'bouquet', 'view'],
  settings: ['shelf', 'peony', 'bed', 'arch', 'lily', 'latte'],
}

/** A strip of photos from edge to edge with the page's title on it. names replaces the usual six. */
export function Banner({ of, names, children }: { of: keyof typeof PHOTOS; names?: string[]; children: ReactNode }) {
  return (
    <header className="banner" data-of={of}>
      {(names ?? PHOTOS[of]).map((name) => <img key={name} src={ready(name)} alt="" />)}
      <div className="tint" />
      <div className="pool">{children}</div>
    </header>
  )
}
