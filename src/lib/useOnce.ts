import { useRef } from 'react'

/**
 * Runs `send` once at a time. A disabled button isn't enough: a double tap comes before it is drawn.
 */
export function useOnce<Args extends unknown[]>(send: (...args: Args) => Promise<unknown>) {
  const isOn = useRef(false)
  return async (...args: Args) => {
    if (isOn.current) return
    isOn.current = true
    try {
      await send(...args)
    } finally {
      isOn.current = false
    }
  }
}
