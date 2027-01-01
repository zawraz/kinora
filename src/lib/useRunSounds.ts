import { useEffect, useRef } from 'react'
import { soundOf, type Run } from './enduranceTimer'
import { playSound, unlockSounds } from './timerSounds'

/** Plays the sounds of a live timer: its start and end, and the last seconds before them. */
export function useRunSounds(run: Run, now: number) {
  const played = useRef<string>(undefined)
  useEffect(() => {
    const next = soundOf(run, now)
    if (!next || next.at === played.current) return
    played.current = next.at
    playSound(next.sound)
  })
  // A timer that was already on when the app was opened had no tap to unlock them: any other one will do.
  useEffect(() => {
    document.addEventListener('click', unlockSounds)
    return () => document.removeEventListener('click', unlockSounds)
  }, [])
}
