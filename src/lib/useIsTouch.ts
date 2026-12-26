import { useSyncExternalStore } from 'react'

const TOUCH = '(pointer: coarse)'

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia?.(TOUCH)
  query?.addEventListener('change', onChange)
  return () => query?.removeEventListener('change', onChange)
}

/** Whether fingers are the main way to point: a phone or a tablet, which have a camera to film with. */
export const useIsTouch = () => useSyncExternalStore(subscribe, () => window.matchMedia?.(TOUCH).matches ?? false)
