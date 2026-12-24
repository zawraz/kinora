import { useEffect, useState } from 'react'

/** How long a pressed "Delete client" waits for the second press. */
export const ARMED_FOR = 3000

/**
 * For a button that acts only on a second press within `ARMED_FOR` of the first; after that it
 * disarms. `press` is what a click does, and `isArmed` is true in between.
 */
export function useArmed(onFire: () => void) {
  const [isArmed, setIsArmed] = useState(false)
  useEffect(() => {
    if (!isArmed) return
    const timer = setTimeout(() => setIsArmed(false), ARMED_FOR)
    return () => clearTimeout(timer)
  }, [isArmed])
  const press = () => {
    if (!isArmed) return setIsArmed(true)
    setIsArmed(false)
    onFire()
  }
  return { isArmed, press }
}
