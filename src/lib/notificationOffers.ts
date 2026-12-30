import { useState } from 'react'
import { useNotifications } from './notifications'

const KEY = 'kinora.notificationOffers'
const AGAIN_AFTER = 30 * 24 * 60 * 60 * 1000

/** When the app last offered notifications on this device, in milliseconds, and whether it did with a review. */
type Offers = { at?: number; withReview?: boolean }

function offersMade(): Offers {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as Offers | null) ?? {}
  } catch {
    return {}
  }
}

/** Remembers that the client had an offer, whatever they answered. */
function keepOffer(offers: Offers): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...offersMade(), ...offers }))
  } catch {
    // Without storage it is offered again next time.
  }
}

/** Forgets them, once the client's account is deleted. */
export function forgetOffers(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Without storage there is nothing to forget.
  }
}

/** Whether there is anything to offer on this device: they are off, and not blocked. */
function useCanOffer(): boolean {
  const state = useNotifications()?.state
  return state === 'off' || state === 'onHomeScreen'
}

/** The offers on the client's home screen: by itself with their first plan and every 30 days, and in their first review. */
export function useHomeOffers({ hasPlan, isFirstReview }: { hasPlan: boolean; isFirstReview: boolean }) {
  const canOffer = useCanOffer()
  const [offers, setOffers] = useState(offersMade)
  const [openedAt] = useState(Date.now)
  const answered = (more: Offers = {}) => {
    keepOffer({ at: Date.now(), ...more })
    setOffers(offersMade())
  }
  return {
    byItself: canOffer && hasPlan && (offers.at === undefined || openedAt - offers.at >= AGAIN_AFTER),
    inReview: canOffer && isFirstReview && !offers.withReview,
    onAnswered: () => answered(),
    onAnsweredInReview: () => answered({ withReview: true }),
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
