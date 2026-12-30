import { useState } from 'react'
import type { ClientPart } from './path'

/**
 * Whether to remind the coach that the plan has unsaved changes: once each time they come to it, and not
 * when they come back from a form of its own. `isUnsaved` is undefined until it is known.
 */
export function usePlanReminder(part: ClientPart | 'endurance', isUnsaved: boolean | undefined) {
  const [state, setState] = useState<'due' | 'open' | 'over'>(part === 'endurance' ? 'over' : 'due')
  const [last, setLast] = useState(part)
  if (part !== last) {
    setLast(part)
    if (part !== 'endurance' && last !== 'endurance') setState('due')
  } else if (part === 'plan' && isUnsaved !== undefined) {
    // Saved or discarded, maybe on another device, there is nothing left to say.
    if (state === 'due') setState(isUnsaved ? 'open' : 'over')
    else if (state === 'open' && !isUnsaved) setState('over')
  }
  return { isOpen: state === 'open', open: () => setState('open'), close: () => setState('over') }
}
