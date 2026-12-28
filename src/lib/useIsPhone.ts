import { useSyncExternalStore } from 'react'

/** Whether the window matches, also after it is turned or resized. Without `matchMedia`, as in tests, it does not. */
const watch = (query: string) => {
  const subscribe = (onChange: () => void) => {
    const list = window.matchMedia?.(query)
    list?.addEventListener('change', onChange)
    return () => list?.removeEventListener('change', onChange)
  }
  return () => useSyncExternalStore(subscribe, () => window.matchMedia?.(query).matches ?? false)
}

/** Below Tailwind's `lg`: where the trainings are a deck to swipe through instead of a grid. */
export const useIsPhone = watch('(max-width: 63.999rem)')

/** Below Tailwind's `md`: where cards are under each other. */
export const useIsNarrow = watch('(max-width: 47.999rem)')
