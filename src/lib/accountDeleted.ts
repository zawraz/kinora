import { useSyncExternalStore } from 'react'
import { goTo, HOME, onScreenChange } from './path'
import { forgetDismissedReview } from './reviewToast'
import { discardUploads } from './uploads'
import { forgetRuns } from './useRun'

/** Whose account was deleted on this device just now. Outside the components, as signing out changes them all. */
let deleted: string | null = null
const listeners = new Set<() => void>()

function set(userId: string | null) {
  deleted = userId
  for (const listener of listeners) listener()
}

/** Forgets what the device keeps of someone whose account is deleted, and opens the screen that says it is. */
export function leaveDeleted(userId: string) {
  discardUploads()
  forgetRuns(userId)
  forgetDismissedReview()
  goTo(HOME, { replace: true })
  set(userId)
  // It is said once: not again after any other screen.
  const stop = onScreenChange(() => {
    stop()
    set(null)
  })
}

/** Nor to the next person who signs in here and out again. */
export function forgetDeletionOfOthers(userId: string) {
  if (deleted !== null && deleted !== userId) set(null)
}

/** Whether the sign-in screen should say that the account is deleted. */
export const useIsAccountDeleted = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    () => deleted !== null,
  )
