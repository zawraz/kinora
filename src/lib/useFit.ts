import { useLayoutEffect, useRef } from 'react'

/**
 * The sizes a workout card can have, from the largest: each step adds a word to the one before. The
 * words are what the classes go by: `short` and `tight` in src/index.css are smaller parts, `brief`
 * leaves out the hint, `near` shows only the next card behind it and `alone` none.
 */
const STEPS = ['', 'brief', 'brief short', 'brief short near', 'brief short near tight', 'brief short near tight alone']

/**
 * Gives a card the largest sizes at which all of it is in sight, whatever is in it: `box` holds the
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
