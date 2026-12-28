import { useLayoutEffect, useRef } from 'react'

/**
 * Runs `change` only while the component is on the screen. For what a form does once it is saved: the
 * answer may come after it was closed, when another one is open, which must not be closed instead.
 */
export function useWhileHere<Args extends unknown[]>(change: (...args: Args) => void) {
  const isHere = useRef(false)
  useLayoutEffect(() => {
    isHere.current = true
    return () => {
      isHere.current = false
    }
  }, [])
  return (...args: Args) => {
    if (isHere.current) change(...args)
  }
}
