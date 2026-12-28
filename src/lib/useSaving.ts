import { useState } from 'react'

/**
 * Runs a change on the server and tells how it goes, so a screen can wait for it or offer a retry.
 * `problemOf` says what is wrong when trying again won't help, which is then the `problem` and not a
 * failure; null for any other error. `forget` is for when what went wrong is no longer what is entered.
 */
export function useSaving<Args extends unknown[]>(
  change: (...args: Args) => Promise<unknown>,
  problemOf?: (error: unknown) => string | null,
) {
  const [state, setState] = useState<'idle' | 'saving' | 'failed'>('idle')
  const [problem, setProblem] = useState<string | null>(null)

  const save = async (...args: Args) => {
    setState('saving')
    setProblem(null)
    try {
      await change(...args)
      setState('idle')
    } catch (error) {
      const known = problemOf?.(error) ?? null
      if (known !== null) {
        setProblem(known)
        setState('idle')
        return
      }
      console.error('Saving failed:', error)
      setState('failed')
    }
  }

  const forget = () => {
    setProblem(null)
    setState((state) => (state === 'failed' ? 'idle' : state))
  }

  return { save, state, problem, forget }
}
