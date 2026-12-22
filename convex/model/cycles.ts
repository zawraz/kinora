import { ConvexError, v, type Infer } from 'convex/values'

/**
 * How a plan is spread over time, chosen from a template. `simple`: every training once is a step,
 * normally a week, repeated a number of times.
 */
export const vCycle = v.union(v.object({ kind: v.literal('simple'), repeats: v.number() }))
export type Cycle = Infer<typeof vCycle>

/** A year of weeks. */
export const MAX_STEPS = 52

/** What a plan has until its coach decides, and what plans from before cycles have. */
export const DEFAULT_CYCLE: Cycle = { kind: 'simple', repeats: 1 }

/** The keys of a cycle's steps, in order. A step keeps its key when others are added or removed. */
export function stepsOf(cycle: Cycle): string[] {
  return Array.from({ length: cycle.repeats }, (_, index) => String(index + 1))
}

export function checkCycle(cycle: Cycle): Cycle {
  const { repeats } = cycle
  if (!Number.isInteger(repeats) || repeats < 1 || repeats > MAX_STEPS) throw new ConvexError({ code: 'INVALID_CYCLE' })
  return cycle
}
