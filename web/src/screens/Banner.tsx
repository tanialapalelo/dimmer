import type { ReactNode } from 'react'
import { ready } from '../lib/photos'

const PHOTOS = {
  join: ['arch', 'peony', 'latte', 'night', 'wing', 'page'],
  goals: ['view', 'roses', 'desk', 'wing', 'rose', 'cocoa'],
  review: ['window', 'satin', 'page', 'dusk', 'bouquet', 'view'],
  settings: ['shelf', 'peony', 'bed', 'arch', 'lily', 'latte'],
}

/** A strip of photos from edge to edge with the page's title on it. */
export function Banner({ of, children }: { of: keyof typeof PHOTOS; children: ReactNode }) {
  return (
    <header className="banner" data-of={of}>
      {PHOTOS[of].map((name) => <img key={name} src={ready(name)} alt="" />)}
      <div className="tint" />
      <div className="pool">{children}</div>
    </header>
  )
}
