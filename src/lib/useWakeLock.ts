import { useEffect } from 'react'

/** Keeps the screen from going dark while `isOn`. Where the browser can't or won't, nothing happens. */
export function useWakeLock(isOn: boolean) {
  useEffect(() => {
    if (!isOn || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let isOver = false
    const ask = async () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return
      try {
        const given = await navigator.wakeLock.request('screen')
        // Asked twice before the first answer, there may be two: one is enough.
        if (isOver || (lock && !lock.released)) void given.release().catch(() => {})
        else lock = given
      } catch {
        // Not allowed now, for example with a low battery.
      }
    }
    void ask()
    // The browser takes it back whenever the page is hidden.
    document.addEventListener('visibilitychange', ask)
    return () => {
      isOver = true
      document.removeEventListener('visibilitychange', ask)
      lock?.release().catch(() => {})
    }
  }, [isOn])
}
