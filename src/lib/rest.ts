/** A rest between two sets that is on, from the tap that ended the set. */
export type Rest = {
  seconds: number
  /** In milliseconds, as from `Date.now()`. */
  startedAt: number
  /** How long the next timed set takes: what the timer of the last one was set to. Missing when that had no timer. */
  next?: number
}

/** Whole seconds left of it; 0 once it is over. */
export const restLeftAt = ({ seconds, startedAt }: Rest, now: number) =>
  Math.min(seconds, Math.max(0, Math.ceil(seconds - (now - startedAt) / 1000)))

/** An end seen only this much later is over: nobody was there, and the next set waits for a tap. */
const LATE_MS = 1500

export const isRestJustOver = ({ seconds, startedAt }: Rest, now: number) => {
  const since = now - startedAt - seconds * 1000
  return since >= 0 && since < LATE_MS
}
