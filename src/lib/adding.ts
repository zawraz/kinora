import { useSyncExternalStore } from 'react'

/** An exercise on its way into a training, or one that didn't get there after its sheet was closed. */
type Adding = { name: string; state: 'saving' | 'failed' }

// Outside the components: without a connection it can take long, and until then the coach may close
// the sheet or leave the page. The training has to say it all the same, or they would add it twice.
const adding = new Map<string, Adding>()
const listeners = new Set<() => void>()

function set(trainingId: string, next: Adding | null) {
  if (next) adding.set(trainingId, next)
  else adding.delete(trainingId)
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The exercise being added to a training; undefined when there is none. */
export const useAdding = (trainingId: string) => useSyncExternalStore(subscribe, () => adding.get(trainingId))

/** Follows a change that adds an exercise to a training. */
export async function followAdding<Id>(trainingId: string, name: string, change: Promise<Id>): Promise<Id> {
  set(trainingId, { name, state: 'saving' })
  try {
    const id = await change
    set(trainingId, null)
    return id
  } catch (error) {
    set(trainingId, { name, state: 'failed' })
    throw error
  }
}

/** Once the coach knows that it failed. */
export function forgetFailed(trainingId: string) {
  if (adding.get(trainingId)?.state === 'failed') set(trainingId, null)
}
