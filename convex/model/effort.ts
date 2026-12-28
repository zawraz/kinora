import { v, type Infer } from 'convex/values'

/**
 * How coaches and clients say how hard a set was: RIR, the reps left in reserve, or RPE, the effort
 * up to 10. Each coach chooses one, for themselves and all their clients.
 */
export const vEffortScale = v.union(v.literal('rir'), v.literal('rpe'))
export type EffortScale = Infer<typeof vEffortScale>
/** Also for a client without a coach. */
export const DEFAULT_SCALE: EffortScale = 'rir'

// Ratings and targets are always kept as reps left, in halves, and only shown in the chosen scale:
// changing the scale changes no stored data, and a plan never mixes both.

/** The most reps left that are told apart: as a rating it means this many or more. */
export const MAX_RIR = 5
const MAX_RPE = 10

/** The reps left to aim for; the same number twice when it is not a range. */
export const vRirTarget = v.object({ min: v.number(), max: v.number() })
export type RirTarget = Infer<typeof vRirTarget>

/** Turns reps left into the scale, and a number of the scale back into reps left. */
export const inScale = (value: number, scale: EffortScale) => (scale === 'rir' ? value : MAX_RPE - value)

/** Whether it can be a rating, or an end of a target. */
export const isRir = (value: number) => value >= 0 && value <= MAX_RIR && Number.isInteger(value * 2)

export const isRirTarget = ({ min, max }: RirTarget) => isRir(min) && isRir(max) && min <= max
