import { useState } from 'react'

/** Runs a change on the server and tells how it goes, so a screen can wait for it or offer a retry. */
export function useSaving<Args extends unknown[]>(change: (...args: Args) => Promise<unknown>) {
  const [state, setState] = useState<'idle' | 'saving' | 'failed'>('idle')

  const save = async (...args: Args) => {
    setState('saving')
    try {
      await change(...args)
      setState('idle')
    } catch (error) {
      console.error('Saving failed:', error)
      setState('failed')
    }
  }

  return { save, state }
}
