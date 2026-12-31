import type { ReactNode } from 'react'

/**
 * What isn't needed any more fades out, and what is below slides into its place. A sheet
 * shrinks along with it. Any gap below belongs inside, as padding, to close with it.
 * With `isNew`, it comes in the same way, the first time it is shown.
 */
export function Leaving({ isGone, isNew = false, children }: { isGone: boolean; isNew?: boolean; children: ReactNode }) {
  return (
    <div
      inert={isGone}
      aria-hidden={isGone || undefined}
      className={`grid ${isNew ? 'motion-safe:starting:grid-rows-[0fr]' : ''} motion-safe:transition-[grid-template-rows] motion-safe:delay-(--time-fade-ahead) motion-safe:duration-(--time-close) motion-safe:ease-fade ${
        isGone ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'
      }`}
    >
      <div
        className={`min-h-0 min-w-0 overflow-hidden ${isNew ? 'motion-safe:starting:opacity-0' : ''} motion-safe:transition-opacity motion-safe:duration-(--time-fade) motion-safe:ease-fade ${
          isGone ? 'opacity-0' : ''
        }`}
      >
        {children}
      </div>
    </div>
  )
}
