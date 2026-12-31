import { useQuery } from 'convex/react'
import { useEffect, useSyncExternalStore } from 'react'
import { api } from '../../convex/_generated/api'
import { goTo, HOME, onScreenChange } from './path'
import { forgetDismissedNews } from './dismissedNews'
import { forgetOffers } from './notificationOffers'
import { endNotifications } from './notifications'
import { forgetDrafts } from './unsaved'
import { discardUploads } from './uploads'
import { forgetRuns } from './useRun'

/** Whose account was deleted on this device just now. Outside the components, as signing out changes them all. */
let deleted: string | null = null
const listeners = new Set<() => void>()

function set(userId: string | null) {
  deleted = userId
  for (const listener of listeners) listener()
}

/** Forgets what the device keeps of someone whose account is deleted, besides the drafts. */
function forgetPerson(userId: string) {
  discardUploads()
  forgetRuns(userId)
  forgetDismissedNews()
  forgetOffers()
  endNotifications()
}

/**
 * For the whole app: does that when the server says that the account was deleted while this device was
 * signed in to it, as on another one. Being signed out for a moment isn't that, and loses nothing.
 */
export function useDeletedElsewhere() {
  const deletedHere = useQuery(api.accounts.deletedHere)
  useEffect(() => {
    if (!deletedHere) return
    forgetPerson(deletedHere)
    // The screens they are for went with the user, in the same answer.
    forgetDrafts()
  }, [deletedHere])
}

/** Forgets them on the device the account was deleted on, and opens the screen that says it is. */
export function leaveDeleted(userId: string) {
  forgetPerson(userId)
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
