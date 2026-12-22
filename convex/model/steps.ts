import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { MAX_STEPS, stepsOf, type Cycle } from './cycles'

export async function finishedSteps(ctx: QueryCtx, programId: Id<'programs'>): Promise<Doc<'finishedSteps'>[]> {
  return await ctx.db
    .query('finishedSteps')
    .withIndex('by_programId', (q) => q.eq('programId', programId))
    .take(MAX_STEPS)
}

/** The step the client is at: the first one not finished. Null after the last one. */
export function currentStep(cycle: Cycle, finished: Pick<Doc<'finishedSteps'>, 'step'>[]): string | null {
  const done = new Set(finished.map(({ step }) => step))
  return stepsOf(cycle).find((step) => !done.has(step)) ?? null
}
