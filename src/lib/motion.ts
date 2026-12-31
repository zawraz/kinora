/** Whether anything may move: not for people who asked their device for less motion, nor in a browser that can't. */
export const moves = () => 'animate' in HTMLElement.prototype && !!window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches

/** The app's own times, in milliseconds, and curves, from index.css. */
export function motion() {
  const style = getComputedStyle(document.documentElement)
  const time = (name: string) => {
    const value = style.getPropertyValue(name).trim()
    // A build may write it in seconds.
    return parseFloat(value) * (value.endsWith('ms') ? 1 : 1000)
  }
  const ease = (name: string) => style.getPropertyValue(name).trim()
  return {
    fade: time('--time-fade'),
    ahead: time('--time-fade-ahead'),
    close: time('--time-close'),
    glide: time('--time-glide'),
    easeFade: ease('--ease-fade'),
    easeGlide: ease('--ease-glide'),
  }
}
