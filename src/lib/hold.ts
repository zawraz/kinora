/** To get into position, before the time begins. */
export const READY_SECONDS = 3
/** Less than the ruler's shortest time was a slip: nothing is taken from it. */
const LEAST_SECONDS = 5

/**
 * The time of a set that is being done, out of `seconds`. `tappedAt` is when it last began to count 3, 2, 1, or null
 * while it is paused; `heldMs` is what was held before that. Both in milliseconds.
 */
export type Hold = { seconds: number; heldMs: number; tappedAt: number | null }

export const heldMsOf = ({ heldMs, tappedAt }: Hold, now: number) =>
  heldMs + (tappedAt === null ? 0 : Math.max(0, now - tappedAt - READY_SECONDS * 1000))

export const pauseHold = (hold: Hold, now: number): Hold => ({ ...hold, heldMs: heldMsOf(hold, now), tappedAt: null })
/** Counts 3, 2, 1 again, to get back into position. */
export const resumeHold = (hold: Hold, now: number): Hold => ({ ...hold, tappedAt: now })

/** What was held until now; null when it was stopped before it counted. */
export function heldOf(hold: Hold, now: number) {
  const held = Math.floor(heldMsOf(hold, now) / 1000)
  return held < LEAST_SECONDS ? null : Math.min(held, hold.seconds)
}
