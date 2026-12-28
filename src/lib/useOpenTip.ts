import { useEffect, useState } from 'react'

/** Which badge's tooltip is open: one at a time, closed by a click anywhere else or by escape. */
export function useOpenTip() {
  const [open, setOpen] = useState<string | null>(null)
  useEffect(() => {
    if (open === null) return
    const close = () => setOpen(null)
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close()
    document.addEventListener('click', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('click', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return { open, toggle: (id: string) => setOpen(open === id ? null : id) }
}
