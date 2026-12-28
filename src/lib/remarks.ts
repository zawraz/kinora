import { MAX_REMARKS_COUNTED } from '../../convex/model/comments'

/**
 * A number of remarks or comments as it is shown. They are counted only up to one past `max`: a `count` above it
 * is written as `max` with a plus, or `left` with one, where only a part of them is meant.
 */
export function remarkCount(count: number, left?: number, max = MAX_REMARKS_COUNTED) {
  const shown = String(left ?? Math.min(count, max))
  return count > max ? `${shown}+` : shown
}
