import { useLayoutEffect, useRef } from 'react'

/** The smallest a title gets, in rem: 14 px at the usual text size. */
const SMALLEST = 0.875

/**
 * Makes a title as large as fits `box`, which has a height of its own: from the size its classes give it down
 * to `SMALLEST`. `content` is all that is in the box, the title included. One that is still too long ends with
 * "…". All sizes are tried before the browser paints, so nothing jumps.
 */
export function useTitleFit(title: string, text?: string) {
  const box = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  useLayoutEffect(() => {
    const [space, all, { style }] = [box.current!, content.current!, heading.current!]
    const fits = () => all.offsetHeight <= space.clientHeight && all.scrollWidth <= all.clientWidth
    const fit = () => {
      style.cssText = ''
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
      let size = parseFloat(getComputedStyle(heading.current!).fontSize) || rem
      while (!fits() && size > SMALLEST * rem) {
        size = Math.max(size - 1, SMALLEST * rem)
        style.fontSize = `${size / rem}rem`
      }
      if (fits()) return
      // Only now may a word break.
      style.overflowWrap = 'anywhere'
      const rest = all.offsetHeight - heading.current!.offsetHeight
      const lines = Math.floor((space.clientHeight - rest) / parseFloat(getComputedStyle(heading.current!).lineHeight))
      if (!fits()) style.cssText += `display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: ${Math.max(lines, 1)}; overflow: hidden`
    }
    fit()
    // The first text can be measured before its font is there.
    document.fonts?.addEventListener('loadingdone', fit)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit)
    observer?.observe(space)
    return () => {
      document.fonts?.removeEventListener('loadingdone', fit)
      observer?.disconnect()
    }
  }, [title, text])

  return { box, content, heading }
}
