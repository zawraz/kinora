import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'

/** What "Back" does on each open screen that has it, the newest last. */
const open: { current: () => void }[] = []
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((each) => each())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** What "Back" in the header does on the open screen; null on a main one, which has the logo there. */
export const useHeaderBack = () => useSyncExternalStore(subscribe, () => open.at(-1) ?? null)

/** Puts "Back" in the header of a phone, in place of the logo, for as long as the component is there. Null for the logo. */
export function usePutHeaderBack(onBack: (() => void) | null): void {
  const latest = useRef(() => {})
  const isPut = onBack !== null
  useLayoutEffect(() => {
    if (onBack) latest.current = onBack
  })
  // Before the browser paints, so that the logo is never seen in between.
  useLayoutEffect(() => {
    if (!isPut) return
    open.push(latest)
    changed()
    return () => {
      open.splice(open.indexOf(latest), 1)
      changed()
    }
  }, [isPut])
}
