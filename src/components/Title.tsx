import type { ReactNode } from 'react'

/** The heading of a screen. Narrow windows get a smaller one, so that long Polish words fit. */
export function Title({ children }: { children: ReactNode }) {
  return (
    <h1 className="text-[min(2.25rem,10vw)] leading-tight md:text-[min(3.75rem,5vw)] font-extrabold tracking-tight text-balance wrap-anywhere">
      {children}
    </h1>
  )
}
