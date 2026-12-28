import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'

/**
 * What isn't needed any more fades out, and what is below slides into its place. In a sheet, the sheet
 * keeps its height, so nothing above moves. Any gap below belongs inside, as padding, to close with it.
 * With `isNew`, it comes in the same way, the first time it is shown.
 */
export function Leaving({ isGone, isNew = false, children }: { isGone: boolean; isNew?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const panel = box.current!.closest('dialog')?.firstElementChild as HTMLElement | null | undefined
    if (!isGone || !panel) return
    // Measured as if it was still open: without motion it is closed already.
    const { style } = box.current!
    style.gridTemplateRows = '1fr'
    panel.style.minHeight = `${panel.getBoundingClientRect().height}px`
    style.gridTemplateRows = ''
  }, [isGone])
  // Another size of the window, such as when a phone is turned, gives the sheet another height.
  useEffect(() => {
    const panel = box.current!.closest('dialog')?.firstElementChild as HTMLElement | null | undefined
    const release = () => panel?.style.removeProperty('min-height')
    window.addEventListener('resize', release)
    return () => {
      window.removeEventListener('resize', release)
      release()
    }
  }, [])
  return (
    <div
      ref={box}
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
