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

/**
 * When a step's results were done: after the step before it finished, until it finished itself.
 * Days decide, and on the day a step finished, so does when a result was saved, as the next step may
 * begin that same day. Results of days before the plan started belong to the plans before it.
 */
export type StepSpan = { from: string; after: Doc<'finishedSteps'> | null; until: Doc<'finishedSteps'> | null }

/** The span of a step of the client's plan; null for one the client hasn't reached. */
export async function stepSpan(
  ctx: QueryCtx,
  clientId: Id<'users'>,
  program: Doc<'programs'> | null,
  step: string,
  current: string | null,
): Promise<StepSpan | null> {
  const until = program ? await findFinished(ctx, program._id, step) : null
  if (!until && step !== current) return null
  const after = await ctx.db
    .query('finishedSteps')
    .withIndex('by_clientId', (q) =>
      until ? q.eq('clientId', clientId).lt('_creationTime', until._creationTime) : q.eq('clientId', clientId),
    )
    .order('desc')
    .first()
  return { from: program?.startedOn ?? '', after, until }
}

async function findFinished(ctx: QueryCtx, programId: Id<'programs'>, step: string) {
  return (await finishedSteps(ctx, programId)).find((finished) => finished.step === step) ?? null
}

/** Far more results than one person has in a cycle or a week of a plan. */
const MAX_STEP_RESULTS = 1000

/** The first day of a span; empty from the very beginning. */
export const startOf = ({ from, after }: StepSpan) => (after && after.finishedOn > from ? after.finishedOn : from)

/** What a client did in the span of a step, newest first; nothing for one they haven't reached. */
export async function stepResults(ctx: QueryCtx, clientId: Id<'users'>, span: StepSpan | null): Promise<Doc<'results'>[]> {
  if (!span) return []
  const { until } = span
  const start = startOf(span)
  const results = await ctx.db
    .query('results')
    .withIndex('by_clientId_and_date', (q) => {
      const since = q.eq('clientId', clientId).gte('date', start)
      return until ? since.lte('date', until.finishedOn) : since
    })
    .order('desc')
    .take(MAX_STEP_RESULTS)
  return results.filter((result) => isInSpan(result, span))
}

/** Whether a result was done in the span of a step. */
export function isInSpan({ date, _creationTime }: Pick<Doc<'results'>, 'date' | '_creationTime'>, { from, after, until }: StepSpan): boolean {
  if (date < from) return false
  if (after && (date < after.finishedOn || (date === after.finishedOn && _creationTime < after._creationTime))) return false
  if (until && (date > until.finishedOn || (date === until.finishedOn && _creationTime > until._creationTime))) return false
  return true
}
