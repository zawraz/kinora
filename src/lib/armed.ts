import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

/** How long a pressed button waits for the second press. */
export const ARMED_FOR = 3000
/** The same where there is something to read first. */
export const ARMED_TO_READ = 15_000
/** How long after the first press the second one counts: until then it is a double press, not an answer. */
export const ARMED_AFTER = 500

/**
 * For a button that acts only on a second press within `time` of the first; after that it disarms.
 * `press` is what a click does, and `isArmed` is true in between. `TimeLeft` shows the time.
 *
 * A double press and a held Enter key only arm it, so give the button `onKeyDown` too.
 */
export function useArmed(onFire: () => void, time = ARMED_FOR) {
  const [isArmed, setIsArmed] = useState(false)
  const armedAt = useRef(0)
  useEffect(() => {
    if (!isArmed) return
    const timer = setTimeout(() => setIsArmed(false), time)
    return () => clearTimeout(timer)
  }, [isArmed, time])
  const press = () => {
    if (!isArmed) {
      armedAt.current = performance.now()
      return setIsArmed(true)
    }
    if (performance.now() - armedAt.current < ARMED_AFTER) return
    setIsArmed(false)
    onFire()
  }
  /** A held Enter key clicks again and again. */
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && event.repeat) event.preventDefault()
  }
  return { isArmed, press, onKeyDown, time }
}
