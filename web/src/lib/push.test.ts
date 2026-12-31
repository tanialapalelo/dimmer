import { afterEach, expect, it, vi } from 'vitest'
import { enableReminders } from './push'

afterEach(() => vi.unstubAllGlobals())

it.each([[{ brave: {} }, /Brave keeps notifications off/], [{}, /couldn't reach its notification service/]])('says what to do when a browser refuses after the person allowed it', async (kind, message) => {
  const pushManager = { getSubscription: async () => null, subscribe: async () => { throw new DOMException('push service error', 'AbortError') } }
  vi.stubGlobal('PushManager', class {})
  vi.stubGlobal('Notification', { permission: 'granted', requestPermission: async () => 'granted' })
  vi.stubGlobal('navigator', { ...kind, language: 'en', serviceWorker: { ready: Promise.resolve({ pushManager }) } })
  await expect(enableReminders('AAAA')).rejects.toThrow(message)
})
