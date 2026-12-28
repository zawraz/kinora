import { ChevronDown } from 'lucide-react'
import { useId, useRef, type ReactNode } from 'react'
import { Leaving } from '../../components/Leaving'
import { useIsNarrow } from '../../lib/useIsPhone'

/** Whether a card is open on a phone, and what its header does. The page keeps it, so that one closes another. */
export type Fold = { isOpen: boolean; onToggle: () => void }

/**
 * The card of a test. On a phone it folds under a header with the name and the `summary`; on a wider
 * screen it is always whole, without the summary. What is folded is out of reach, but stays in place, so
 * that a card can close with the same motion as anything else that leaves (`Leaving`).
 */
export function FoldingCard({
  title,
  summary,
  badge,
  action,
  how,
  fold: { isOpen, onToggle },
  className = '',
  children,
}: {
  title: string
  /** The latest result, or that there is none. */
  summary: ReactNode
  /** A `Badge`, such as whose test it is. */
  badge?: ReactNode
  /** The coach's pencil. */
  action?: ReactNode
  /** How to do the test. */
  how: string
  fold: Fold
  className?: string
  children: ReactNode
}) {
  const id = useId()
  const header = useRef<HTMLButtonElement>(null)
  const folds = useIsNarrow()

  if (!folds) {
    return (
      // Can take the focus when nothing in it had it.
      <section aria-labelledby={id} tabIndex={-1} className={`flex min-w-0 flex-col gap-4 slab bg-card-a p-5 outline-none ${className}`}>
        <div className="flex items-center justify-between gap-3">
          <h2 id={id} className="min-w-0 text-2xl font-extrabold wrap-anywhere">
            {title}
          </h2>
          {(badge || action) && (
            <div className="flex flex-none items-center gap-2">
              {badge}
              {action}
            </div>
          )}
        </div>
        <p className="wrap-anywhere whitespace-pre-line">{how}</p>
        {children}
      </section>
    )
  }
  return (
    <section aria-labelledby={id} className={`min-w-0 slab bg-card-a ${className}`}>
      <h2>
        <button
          ref={header}
          type="button"
          aria-expanded={isOpen}
          aria-controls={`${id}-panel`}
          onClick={() => {
            keepInSight(header.current!)
            onToggle()
          }}
          className="flex w-full scroll-mt-[calc(var(--spacing-header)+0.5rem)] cursor-pointer items-center justify-between gap-4 px-4 py-3 text-left focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-action"
        >
          <span className="flex min-w-0 flex-col gap-1">
            <span id={id} className="text-xl font-extrabold wrap-anywhere">
              {title}
            </span>{' '}
            {/* Not in the letters of the heading it is in. */}
            <span className="font-sans font-normal">{summary}</span>
          </span>
          <ChevronDown
            aria-hidden
            strokeWidth={2.5}
            className={`size-6 flex-none motion-safe:transition-transform motion-safe:duration-(--time-close) motion-safe:ease-fade ${isOpen ? 'rotate-180' : ''}`}
          />
        </button>
      </h2>
      <div id={`${id}-panel`}>
        <Leaving isGone={!isOpen}>
          <div className="flex flex-col gap-4 px-4 pt-1 pb-4">
            {badge && <div className="flex">{badge}</div>}
            <div className="flex items-start gap-3">
              <p className="min-w-0 flex-1 wrap-anywhere whitespace-pre-line">{how}</p>
              {action}
            </div>
            {children}
          </div>
        </Leaving>
      </div>
    </section>
  )
}

/** Somewhat longer than cards take to open and close: `--time-fade-ahead` and `--time-close` in index.css. */
const UNTIL_STILL = 500

/** Ends the last one, for whoever presses another header before it is done. */
let stopLast = () => {}

/**
 * Scrolls along while a card above closes, so that this doesn't slide out over the top of the screen, nor
 * under the bar there (its `scroll-margin-top`); one that was partly under it already goes no higher than
 * it was. Call it before anything closes. Whoever scrolls meanwhile decides.
 */
function keepInSight(element: HTMLElement) {
  const top = () => element.getBoundingClientRect().top
  const highest = Math.min(top(), parseFloat(getComputedStyle(element).scrollMarginTop) || 0)
  const began = performance.now()
  stopLast()
  let isOver = false
  const stop = () => {
    isOver = true
  }
  stopLast = stop
  const events = ['wheel', 'touchmove'] as const
  events.forEach((event) => window.addEventListener(event, stop, { passive: true, once: true }))
  const follow = () => {
    const above = top() - highest
    if (!isOver && above < 0) window.scrollBy(0, above)
    if (!isOver && element.isConnected && performance.now() - began < UNTIL_STILL) requestAnimationFrame(follow)
    else events.forEach((event) => window.removeEventListener(event, stop))
  }
  // Once React has closed the other one, also when that is without motion.
  requestAnimationFrame(follow)
}
