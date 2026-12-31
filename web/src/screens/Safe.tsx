import { Component, type ReactNode } from 'react'
import { t } from '../lib/words'

/** A mistake in the app shows this instead of an empty screen. Nothing that was saved is lost. */
export class Safe extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false }

  static getDerivedStateFromError() {
    return { broken: true }
  }

  override render() {
    if (!this.state.broken) return this.props.children
    return (
      <main className="page broken">
        <div className="notice stack">
          <p role="alert">{t('Something went wrong. What you saved is still there.')}</p>
          <button className="primary" onClick={() => window.location.assign('/')}>{t('Open Dimmer again')}</button>
        </div>
      </main>
    )
  }
}
