import { ConvexError, v, type Infer } from 'convex/values'
import { checkName, checkText } from './trainings'

/** A block of a periodized plan with one goal, made of microcycles, normally weeks. */
export const vMesocycle = v.object({
  name: v.string(),
  /** What the block is for, in the coach's own words; may be empty. */
  goal: v.string(),
  /** `key` stays the same when others are added or removed. A lighter one is for recovery. */
  microcycles: v.array(v.object({ key: v.string(), isLighter: v.boolean() })),
})
export type Mesocycle = Infer<typeof vMesocycle>

/**
 * How a plan is spread over time, chosen from a template. `simple`: every training once is a step,
 * normally a week, repeated a number of times. `periodized`: each microcycle is a step with its own
 * trainings.
 *
 * In the app's texts a step of a simple plan is a "cycle", and all of them together the "plan".
 */
export const vCycle = v.union(
  v.object({ kind: v.literal('simple'), repeats: v.number() }),
  v.object({ kind: v.literal('periodized'), mesocycles: v.array(vMesocycle) }),
)
export type Cycle = Infer<typeof vCycle>

/** A year of weeks. */
export const MAX_STEPS = 52
export const MAX_GOAL = 200

/** What a plan has until its coach decides, and what plans from before cycles have. */
export const DEFAULT_CYCLE: Cycle = { kind: 'simple', repeats: 1 }

/** The keys of a cycle's steps, in order. A step keeps its key when others are added or removed. */
export function stepsOf(cycle: Cycle): string[] {
  if (cycle.kind === 'simple') return Array.from({ length: cycle.repeats }, (_, index) => String(index + 1))
  return cycle.mesocycles.flatMap(({ microcycles }) => microcycles.map(({ key }) => key))
}

/** The mesocycle a step belongs to, when the plan has any. */
export const mesocycleOf = (cycle: Cycle, step: string): Mesocycle | undefined =>
  cycle.kind === 'periodized'
    ? cycle.mesocycles.find(({ microcycles }) => microcycles.some(({ key }) => key === step))
    : undefined

export function checkCycle(cycle: Cycle): Cycle {
  const invalid = new ConvexError({ code: 'INVALID_CYCLE' })
  if (cycle.kind === 'simple') {
    const { repeats } = cycle
    if (!Number.isInteger(repeats) || repeats < 1 || repeats > MAX_STEPS) throw invalid
    return cycle
  }
  const steps = stepsOf(cycle)
  if (steps.length < 1 || steps.length > MAX_STEPS || new Set(steps).size < steps.length) throw invalid
  if (!steps.every((key) => /^\d{1,6}$/.test(key))) throw invalid
  if (cycle.mesocycles.some(({ microcycles }) => microcycles.length === 0)) throw invalid
  return {
    kind: 'periodized',
    mesocycles: cycle.mesocycles.map(({ name, goal, microcycles }) => ({
      name: checkName(name),
      goal: checkText(goal, MAX_GOAL),
      microcycles,
    })),
  }
}
