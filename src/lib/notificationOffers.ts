import { useState, useSyncExternalStore } from 'react'
import { useNotifications } from './notifications'

const KEY = 'kinora.notificationOffers'
const AGAIN_AFTER = 30 * 24 * 60 * 60 * 1000

/** When the app last offered notifications on this device, in milliseconds, and whether it did with a review. */
type Offers = { at?: number; withReview?: boolean }

const listeners = new Set<() => void>()
/** For a browser without storage: until the app is closed. */
let unstored: string | null = null

function stored(): string | null {
  try {
    return localStorage.getItem(KEY) ?? unstored
  } catch {
    return unstored
  }
}

function store(offers: string | null): void {
  unstored = null
  try {
    if (offers === null) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, offers)
  } catch {
    unstored = offers
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

function read(offers: string | null): Offers {
  try {
    return (JSON.parse(offers ?? 'null') as Offers | null) ?? {}
  } catch {
    return {}
  }
}

/** Remembers that the client had an offer, whatever they answered. Any other one that is open goes. */
const keepOffer = (offers: Offers) => store(JSON.stringify({ ...read(stored()), ...offers }))

/** Forgets them, once the client's account is deleted. */
export const forgetOffers = () => store(null)

/** Whether there is anything to offer on this device: they are off, and not blocked. */
function useCanOffer(): boolean {
  const state = useNotifications()?.state
  return state === 'off' || state === 'onHomeScreen'
}

/** The offers on the client's home screen: by itself with their first plan and every 30 days, and in their first review. */
export function useHomeOffers({ hasPlan, isFirstReview }: { hasPlan: boolean; isFirstReview: boolean }) {
  const canOffer = useCanOffer()
  const offers = read(useSyncExternalStore(subscribe, stored))
  const [openedAt] = useState(Date.now)
  return {
    byItself: canOffer && hasPlan && (offers.at === undefined || openedAt - offers.at >= AGAIN_AFTER),
    inReview: canOffer && isFirstReview && !offers.withReview,
    onAnswered: () => keepOffer({ at: Date.now() }),
    onAnsweredInReview: () => keepOffer({ at: Date.now(), withReview: true }),
  }
}

/** The offer after the client's first comment. `onWritten` is for each one they have written. */
export function useCommentOffer() {
  const canOffer = useCanOffer()
  const hasWritten = useNotifications()?.hasWritten
  const [isMade, setIsMade] = useState(false)
  return {
    isOpen: isMade && canOffer,
    onWritten: () => {
      if (!canOffer || hasWritten !== false) return
      keepOffer({ at: Date.now() })
      setIsMade(true)
    },
    onAnswered: () => setIsMade(false),
  }
}

/** The offer after a coach gives a note a deadline: the first time, then at most every 30 days. */
export function useDeadlineOffer() {
  const canOffer = useCanOffer()
  const [isMade, setIsMade] = useState(false)
  return {
    isOpen: isMade && canOffer,
    onDeadline: () => {
      const { at } = read(stored())
      if (!canOffer || (at !== undefined && Date.now() - at < AGAIN_AFTER)) return
      keepOffer({ at: Date.now() })
      setIsMade(true)
    },
    onAnswered: () => setIsMade(false),
  }
}
