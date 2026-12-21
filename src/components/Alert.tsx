import type { ReactNode } from 'react'

/** Says what went wrong. */
export function Alert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-2xl bg-card-warmup p-4 md:text-xl">
      {children}
    </p>
  )
}
