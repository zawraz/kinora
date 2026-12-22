import { useLayoutEffect, useRef } from 'react'

/** For the root of what replaces something longer in a sheet, which may be scrolled far down. */
export function useSheetTop<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useLayoutEffect(() => {
    const dialog = ref.current?.closest('dialog')
    if (dialog) dialog.scrollTop = 0
  }, [])
  return ref
}
