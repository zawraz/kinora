import { useState } from 'react'

/**
 * Whether to remind the coach that the plan has unsaved changes: once each time they come to it, and not
 * when they come back from a form of its own. `isUnsaved` is undefined until it is known.
 */
export function usePlanReminder(page: 'plan' | 'endurance', isUnsaved: boolean | undefined) {
  const [state, setState] = useState<'due' | 'open' | 'over'>(page === 'endurance' ? 'over' : 'due')
  if (page === 'plan' && isUnsaved !== undefined) {
    // Saved or discarded, maybe on another device, there is nothing left to say.
    if (state === 'due') setState(isUnsaved ? 'open' : 'over')
    else if (state === 'open' && !isUnsaved) setState('over')
  }
  return { isOpen: state === 'open', open: () => setState('open'), close: () => setState('over') }
}
