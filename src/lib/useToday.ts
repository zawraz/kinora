import { useEffect, useState } from 'react'
import { today } from './dates'

/** How often to look whether a new day has begun. */
const LOOK_EVERY_MS = 30_000

/** Today where the person is, also after midnight and after the app was left open for days. */
export function useToday(): string {
  const [day, setDay] = useState(() => today())
  useEffect(() => {
    const look = () => setDay(today())
    const timer = setInterval(look, LOOK_EVERY_MS)
    document.addEventListener('visibilitychange', look)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [])
  return day
}
