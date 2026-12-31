import { useMutation, useQuery } from 'convex/react'
import { useEffect, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { currentLanguage } from '../i18n'
import { convex } from './convex'
import { utcOffset } from './dates'
import { goTo } from './path'
import { hasUnsaved } from './unsaved'
import { useKept } from './useKept'

/*
 * Notifications on this phone or computer. Each is turned on by itself: its browser asks for permission and
 * gives an address, which the server then sends to. `public/push.js` shows what comes.
 */

/** What the browser allows. An iPhone or iPad only has notifications for an app on its home screen. */
type Browser = { allows: 'yes' | 'no' | 'onHomeScreen' | 'never'; subscription: PushSubscription | null }

const canNotify = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
/** An iPad says it is a Mac, but no Mac has a touch screen. */
const isAppleTouch = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
const isOnHomeScreen = () => (navigator as { standalone?: boolean }).standalone === true

async function look(): Promise<Browser> {
  if (!canNotify()) return { allows: isAppleTouch() && !isOnHomeScreen() ? 'onHomeScreen' : 'never', subscription: null }
  if (Notification.permission === 'denied') return { allows: 'no', subscription: null }
  const registration = await navigator.serviceWorker.getRegistration()
  return { allows: 'yes', subscription: (await registration?.pushManager.getSubscription()) ?? null }
}

let browser: Browser | null = null
const listeners = new Set<() => void>()

async function refresh() {
  try {
    browser = await look()
  } catch {
    // Such as in a private window. There is nothing to turn on then.
    browser = { allows: 'never', subscription: null }
  }
  for (const listener of listeners) listener()
}

/** They may have been allowed or blocked in the browser's settings meanwhile. */
const refreshIfSeen = () => {
  if (document.visibilityState === 'visible') void refresh()
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) {
    document.addEventListener('visibilitychange', refreshIfSeen)
    void refresh()
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) document.removeEventListener('visibilitychange', refreshIfSeen)
  }
}

/** How long the service worker may take to start, the first time the app is opened. */
const STARTS_WITHIN = 10_000

/** The service worker once it runs; there is none in development. */
const worker = () =>
  Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('No service worker')), STARTS_WITHIN)),
  ])

const bytesOf = (base64url: string) => Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), (character) => character.charCodeAt(0))

/** What the server needs to send to this browser. */
function addressOf(subscription: PushSubscription) {
  const { endpoint, keys } = subscription.toJSON()
  return { endpoint: endpoint!, p256dh: keys!.p256dh!, auth: keys!.auth! }
}

/** - `off` and `on` can be changed here; `blocked` only in the browser, and `onHomeScreen` once the app is there. */
export type NotificationState = 'off' | 'on' | 'blocked' | 'onHomeScreen'

/** The signed-in client's or coach's notifications on this device. Null for anyone else, until that is known, and where there are none. */
export function useNotifications() {
  const now = useSyncExternalStore(subscribe, () => browser)
  const here = useKept(useQuery(api.notifications.here, now ? { endpoint: now.subscription?.endpoint } : 'skip'))
  const add = useMutation(api.notifications.turnOn)
  const remove = useMutation(api.notifications.turnOff)
  if (!now || !here || now.allows === 'never') return null

  const { allows, subscription } = now
  const isOn = subscription !== null && here.language !== null
  const state: NotificationState = allows === 'no' ? 'blocked' : allows === 'onHomeScreen' ? allows : isOn ? 'on' : 'off'
  return {
    state,
    hasWritten: here.hasWritten,
    /** Asks for permission, so only for a tap. Whether they are on now: the answer may be no. */
    turnOn: async (): Promise<boolean> => {
      if ((await Notification.requestPermission()) !== 'granted') {
        await refresh()
        return false
      }
      const { pushManager } = await worker()
      // One from before may be for other keys, or known as gone.
      await (await pushManager.getSubscription())?.unsubscribe()
      const added = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytesOf(here.publicKey) })
      await add({ ...addressOf(added), language: currentLanguage(), utcOffset: utcOffset() })
      await refresh()
      return true
    },
    turnOff: async () => {
      if (!subscription) return
      await remove({ endpoint: subscription.endpoint })
      await subscription.unsubscribe()
      await refresh()
    },
  }
}

/** For the whole app: the notifications here come in the language the app has here, and by the clock here. */
export function useNotificationsInStep() {
  const { i18n } = useTranslation()
  const now = useSyncExternalStore(subscribe, () => browser)
  const subscription = now?.subscription
  const known = useQuery(api.notifications.here, subscription ? { endpoint: subscription.endpoint } : 'skip')
  const knownLanguage = known?.language
  const knownOffset = known?.utcOffset
  const change = useMutation(api.notifications.turnOn)
  const { language } = i18n
  const offset = utcOffset()
  useEffect(() => {
    if (!subscription || !knownLanguage || (knownLanguage === currentLanguage() && knownOffset === offset)) return
    // Without a connection it is changed the next time the app is opened.
    change({ ...addressOf(subscription), language: currentLanguage(), utcOffset: offset }).catch(() => {})
  }, [subscription, knownLanguage, knownOffset, language, offset, change])
}

/** Ends them on this device, whose next user may be someone else: with the account, or for whoever signs out. */
export function endNotifications({ isSigningOut = false } = {}) {
  const subscription = browser?.subscription
  if (!subscription) return
  if (isSigningOut) convex?.mutation(api.notifications.turnOff, { endpoint: subscription.endpoint }).catch(() => {})
  // By itself it is enough: the server forgets an address that takes no more.
  subscription.unsubscribe().then(refresh, () => {})
}

/** Opens what a notification is about, when it is tapped while the app is open. Nothing that is being written is lost. */
export function openFromNotifications() {
  if (!('serviceWorker' in navigator)) return
  navigator.serviceWorker.addEventListener('message', ({ data }: MessageEvent<{ kind?: string; path?: string } | null>) => {
    if (data?.kind === 'open' && data.path && !hasUnsaved() && !window.location.pathname.endsWith('/timer')) goTo(data.path)
  })
}
