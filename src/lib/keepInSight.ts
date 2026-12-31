/** Somewhat longer than cards take to open and close: `--time-fade-ahead` and `--time-close` in index.css. */
const UNTIL_STILL = 500

/** Ends the last one, for whoever presses another header before it is done. */
let stopLast = () => {}

/**
 * Scrolls along while a card above closes, so that this doesn't slide out over the top of the screen, nor
 * under the bar there (its `scroll-margin-top`); one that was partly under it already goes no higher than
 * it was. Call it before anything closes. Whoever scrolls meanwhile decides.
 */
export function keepInSight(element: HTMLElement) {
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
