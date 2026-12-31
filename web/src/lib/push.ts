import { ApiError, api } from './api'
import { t } from './words'
import { count } from './count'

export type ReminderState = 'on' | 'off' | 'blocked' | 'unsupported'

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

export async function reminderState(): Promise<ReminderState> {
  if (!supported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  const registration = await navigator.serviceWorker.getRegistration()
  const subscription = await registration?.pushManager.getSubscription()
  return Notification.permission === 'granted' && subscription ? 'on' : 'off'
}

/** Asks for permission (call it from a tap) and subscribes this phone. */
export async function enableReminders(pushKey: string): Promise<ReminderState> {
  if (!supported()) return 'unsupported'
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off'
  await subscribe(pushKey)
  count('reminders-on')
  return 'on'
}

/** Browsers replace subscriptions now and then, so the server hears the current one on every visit. */
export async function refreshReminders(pushKey: string): Promise<void> {
  if ((await reminderState()) === 'on') await subscribe(pushKey)
}

/** Replaces a subscription that the push service no longer delivers to. */
export async function renewReminders(pushKey: string): Promise<void> {
  const { pushManager } = await navigator.serviceWorker.ready
  await (await pushManager.getSubscription())?.unsubscribe()
  await subscribe(pushKey)
}

/** Stops the reminders on this phone, here and on the server. */
export async function disableReminders(): Promise<void> {
  if (!supported()) return
  const subscription = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()
  if (!subscription) return
  await api.unsubscribe(subscription.endpoint)
  await subscription.unsubscribe()
}

async function subscribe(pushKey: string): Promise<void> {
  const { pushManager } = await navigator.serviceWorker.ready
  const key = decodeKey(pushKey)
  let subscription = await pushManager.getSubscription()
  if (subscription && !sameKey(subscription.options.applicationServerKey, key)) {
    await subscription.unsubscribe() // made for an older server key, which can no longer send
    subscription = null
  }
  try {
    subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  } catch {
    // Allowed by the person, but the browser can't reach or doesn't use its push service. Brave has that off at first.
    throw new ApiError(t('brave' in navigator ? 'You allowed it, but Brave keeps notifications off at first. Open brave://settings/privacy, turn on “Use Google services for push messaging”, restart Brave and try again.' : "You allowed it, but your browser couldn't reach its notification service. Check your connection, or try another browser."), 0)
  }
  await api.subscribe(subscription.toJSON())
}

function decodeKey(key: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
}

function sameKey(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (!a) return false
  const bytes = new Uint8Array(a)
  return bytes.length === b.length && bytes.every((byte, i) => byte === b[i])
}
