import type { ReactNode } from 'react'

/** Says what went wrong. */
export function Alert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" data-moves className="rounded-2xl border-3 border-ink bg-signal p-4 md:text-xl">
      {children}
    </p>
  )
}
