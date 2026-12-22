import { useSyncExternalStore } from 'react'

/** Below Tailwind's `lg`: where the trainings are a deck to swipe through instead of a grid. */
const PHONE = '(max-width: 63.999rem)'

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia?.(PHONE)
  query?.addEventListener('change', onChange)
  return () => query?.removeEventListener('change', onChange)
}

/** Whether the window is phone-sized. Without `matchMedia`, as in tests, it is not. */
export const useIsPhone = () => useSyncExternalStore(subscribe, () => window.matchMedia?.(PHONE).matches ?? false)
