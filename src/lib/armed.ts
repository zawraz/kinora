import { useEffect, useState } from 'react'

/** How long a pressed button waits for the second press. */
export const ARMED_FOR = 3000
/** The same where there is something to read first. */
export const ARMED_TO_READ = 15_000

/**
 * For a button that acts only on a second press within `time` of the first; after that it disarms.
 * `press` is what a click does, and `isArmed` is true in between. `TimeLeft` shows the time.
 */
export function useArmed(onFire: () => void, time = ARMED_FOR) {
  const [isArmed, setIsArmed] = useState(false)
  useEffect(() => {
    if (!isArmed) return
    const timer = setTimeout(() => setIsArmed(false), time)
    return () => clearTimeout(timer)
  }, [isArmed, time])
  const press = () => {
    if (!isArmed) return setIsArmed(true)
    setIsArmed(false)
    onFire()
  }
  return { isArmed, press, time }
}
