import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { readRun, settle, type Run } from './enduranceTimer'

// Where the live timer is kept: on this device, for each user and training. Outside the components, so
// that every screen sees the same one.

const prefixOf = (userId: string) => `kinora.timer.${userId}.`
const keyOf = (userId: string, trainingId: string) => `${prefixOf(userId)}${trainingId}`
/** The last text read under each key, so that the same text is the same run. */
const read = new Map<string, { text: string | null; run: Run | null }>()
/** Where the browser keeps nothing, it lasts until the app is closed. */
const unsaved = new Map<string, string>()
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  // Changed in another tab.
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

function textOf(key: string) {
  try {
    return unsaved.get(key) ?? localStorage.getItem(key)
  } catch {
    return null
  }
}

function get(key: string): Run | null {
  const text = textOf(key)
  const known = read.get(key)
  if (known?.text === text) return known.run
  const run = readRun(text)
  read.set(key, { text, run })
  return run
}

function set(key: string, run: Run | null) {
  const text = run && JSON.stringify(run)
  unsaved.delete(key)
  try {
    if (text === null) localStorage.removeItem(key)
    else localStorage.setItem(key, text)
  } catch {
    if (text !== null) unsaved.set(key, text)
  }
  for (const listener of listeners) listener()
}

/** The timer of a training, if it was started on this device, and how to change it. */
export function useRun(userId: string, trainingId: string) {
  const key = keyOf(userId, trainingId)
  const run = useSyncExternalStore(subscribe, () => get(key))
  /** Goes by the latest one, whatever is on the screen, with a part that has ended by itself ended. */
  const change = useCallback(
    (next: (run: Run, now: number) => Run) => {
      const latest = get(key)
      if (!latest) return
      const now = Date.now()
      const changed = next(settle(latest, now), now)
      if (changed !== latest) set(key, changed)
    },
    [key],
  )
  const start = useCallback((run: Run) => set(key, run), [key])
  /** With `sent`, only if nothing has changed since then. */
  const discard = useCallback(
    (sent?: Run) => {
      if (!sent || get(key) === sent) set(key, null)
    },
    [key],
  )
  return { run, start, change, discard }
}

function keysOf(prefix: string) {
  try {
    const kept = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index) ?? '')
    return [...new Set([...kept, ...unsaved.keys()])].filter((key) => key.startsWith(prefix)).sort()
  } catch {
    return [...unsaved.keys()].filter((key) => key.startsWith(prefix))
  }
}

/** All the timers a user has on this device; broken ones aren't there. */
export function useRuns(userId: string): { trainingId: string; run: Run }[] {
  const prefix = prefixOf(userId)
  // As text, so that the same ones are the same answer.
  const keys = useSyncExternalStore(subscribe, () => keysOf(prefix).filter(get).join(' '))
  return keys.split(' ').flatMap((key) => {
    const run = key ? get(key) : null
    return run ? [{ trainingId: key.slice(prefix.length), run }] : []
  })
}

/** Forgets all of them, once the user's account is deleted. */
export function forgetRuns(userId: string) {
  for (const key of keysOf(prefixOf(userId))) set(key, null)
}

/** The time now, a few times a second and as soon as the page is seen again. */
export function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const timer = setInterval(tick, 200)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return now
}
