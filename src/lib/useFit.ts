import { useLayoutEffect, useRef } from 'react'

/**
 * What a workout card can do to fit, in the order it is tried. The words are what the classes go by:
 * `brief` leaves out the hint, `short` and `tight` in src/index.css are smaller parts, `near` shows
 * only the next card behind it and `alone` none. Rather fewer cards behind than the smallest parts;
 * but where those are needed anyway, they may leave room for all the cards again.
 */
const STEPS = [
  '',
  'brief',
  'brief short',
  'brief short near',
  'brief short tight',
  'brief short near tight',
  'brief short near tight alone',
]

/**
 * Gives a card the first of the steps at which all of it is in sight, whatever is in it: `box` holds the
 * card and those behind it, and gets the step as `data-fit`. When not even the smallest will do, the
 * card scrolls. All steps are tried before the browser paints, so nothing jumps.
 */
export function useFit<Box extends HTMLElement, Card extends HTMLElement>() {
  const box = useRef<Box>(null)
  const card = useRef<Card>(null)

  // After every render, as any of them can change what is in the card.
  useLayoutEffect(() => {
    const [outer, inner] = [box.current, card.current]
    if (!outer || !inner) return
    const fit = () => {
      for (const step of STEPS) {
        outer.dataset.fit = step
        if (inner.scrollHeight <= inner.clientHeight) return
      }
    }
    fit()
    // The first text can be measured before its font is there.
    document.fonts?.addEventListener('loadingdone', fit)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit)
    observer?.observe(inner)
    return () => {
      document.fonts?.removeEventListener('loadingdone', fit)
      observer?.disconnect()
    }
  })

  return { box, card }
}
