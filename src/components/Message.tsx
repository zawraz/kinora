import type { ReactNode } from 'react'

/** A line on an otherwise empty screen. */
export function Message({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center p-6 text-lg md:text-2xl">
      <p role="status">{children}</p>
    </main>
  )
}
