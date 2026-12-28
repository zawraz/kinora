import { convex } from './convex'
import { onScreenChange, trainingId } from './path'
import { hasUnsaved, onUnsavedChange } from './unsaved'

/** Whether something is on its way to the server. */
const isSending = () => {
  const { inflightMutations = 0, inflightActions = 0 } = convex?.connectionState() ?? {}
  return inflightMutations + inflightActions > 0
}

/**
 * Whether a reload loses nothing: nothing is unsaved or being sent, no sheet is open, where something may
 * be half written, and no timer is on the screen, whose sound a reload would silence until the next tap.
 */
const isQuiet = () =>
  !hasUnsaved() && !isSending() && !document.querySelector('dialog[open]') && !window.location.pathname.endsWith('/timer')
/** In a training a set may be half entered, so there only another screen will do. */
const isTraining = () => trainingId(window.location.pathname) !== null

let stopWaiting = () => {}
/**
 * Runs `next`, a reload to a new version of the app, at once when that loses nothing. Otherwise it waits
 * for the first such moment out of sight: when the page is hidden, or when another screen is opened. If
 * none comes, the app has the new version anyway the next time it is opened.
 */
export function whenQuiet(next: () => void) {
  stopWaiting()
  if (isQuiet() && !isTraining()) return next()
  let isWaiting = true
  const go = () => {
    if (!isWaiting || !isQuiet()) return
    stopWaiting()
    next()
  }
  const goIfHidden = () => {
    if (document.visibilityState === 'hidden' && !isTraining()) go()
  }
  // Once the change is on the screen: a new screen without the forms and sheets of the one before.
  const stops = [onScreenChange(() => setTimeout(go)), onUnsavedChange(() => setTimeout(goIfHidden))]
  document.addEventListener('visibilitychange', goIfHidden)
  stopWaiting = () => {
    isWaiting = false
    stopWaiting = () => {}
    document.removeEventListener('visibilitychange', goIfHidden)
    for (const stop of stops) stop()
  }
}
