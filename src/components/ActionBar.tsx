import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Moving } from './Moving'
import { MOVES } from '../lib/moves'

/**
 * A screen's own buttons, fixed to the bottom of the window: above the coach's footer on a phone, and
 * beside the pane on a computer. It keeps as much room at the end of the page, so nothing stays
 * hidden behind it. One that comes and goes fades: `isGone` while it is on its way out.
 */
export function ActionBar({ label, isGone = false, children }: { label: string; isGone?: boolean; children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(0)

  useEffect(() => {
    const element = bar.current
    if (!element) return
    const measure = () => setHeight(element.offsetHeight)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return (
    <>
      <div aria-hidden style={{ height }} className="flex-none" />
      <div
        ref={bar}
        role="region"
        aria-label={label}
        inert={isGone}
        className={`fixed right-0 bottom-(--footer) left-(--pane) z-20 border-t-3 border-ink bg-concrete px-4 py-3 md:px-12 md:py-4 motion-safe:transition-opacity motion-safe:duration-(--time-fade) motion-safe:ease-fade motion-safe:starting:opacity-0 ${isGone ? 'opacity-0' : ''}`}
      >
        <Moving only={MOVES} className="mx-auto flex w-full max-w-[100rem] flex-wrap items-center gap-2 min-[150rem]:max-w-[132rem] md:gap-3">
          {children}
        </Moving>
      </div>
    </>
  )
}

