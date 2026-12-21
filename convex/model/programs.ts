import { ConvexError } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { MutationCtx, QueryCtx } from '../_generated/server'
import { activeCoaching } from './coachings'
import { DEFAULT_CYCLE, MAX_STEPS, stepsOf, type Cycle } from './cycles'
import { MAX_TRAININGS } from './trainings'

// A client's plan is a `programs` row with its trainings. Plans from before programs have trainings
// only: they are read as a simple cycle repeated once, and get their row with the first change.

/** The plan a client follows now; null when there is no row for it, see above. */
export async function activeProgram(ctx: QueryCtx, clientId: Id<'users'>): Promise<Doc<'programs'> | null> {
  return await ctx.db
    .query('programs')
    .withIndex('by_clientId_and_state', (q) => q.eq('clientId', clientId).eq('state', 'active'))
    .unique()
}

/** The trainings in a client's plan, oldest first. */
export async function trainingsIn(
  ctx: QueryCtx,
  clientId: Id<'users'>,
  program: Doc<'programs'> | null,
): Promise<Doc<'trainings'>[]> {
  if (program) {
    return await ctx.db
      .query('trainings')
      .withIndex('by_programId_and_endedAt', (q) => q.eq('programId', program._id).eq('endedAt', undefined))
      .take(MAX_TRAININGS)
  }
  return await ctx.db
    .query('trainings')
    .withIndex('by_clientId_and_programId_and_endedAt', (q) =>
      q.eq('clientId', clientId).eq('programId', undefined).eq('endedAt', undefined),
    )
    .take(MAX_TRAININGS)
}

/** The client's plan, made now when it has no row yet. */
export async function ensureProgram(ctx: MutationCtx, clientId: Id<'users'>): Promise<Doc<'programs'>> {
  const program = await activeProgram(ctx, clientId)
  if (program) return program
  const trainings = await trainingsIn(ctx, clientId, null)
  const programId = await ctx.db.insert('programs', {
    clientId,
    coachId: (await activeCoaching(ctx, clientId))?.coachId,
    state: 'active',
    cycle: DEFAULT_CYCLE,
  })
  for (const { _id } of trainings) await ctx.db.patch('trainings', _id, { programId })
  return (await ctx.db.get('programs', programId))!
}

export async function finishedSteps(ctx: QueryCtx, programId: Id<'programs'>): Promise<Doc<'finishedSteps'>[]> {
  return await ctx.db
    .query('finishedSteps')
    .withIndex('by_programId', (q) => q.eq('programId', programId))
    .take(MAX_STEPS)
}

/** What the client completed or skipped in one step. */
export async function completionsIn(
  ctx: QueryCtx,
  programId: Id<'programs'>,
  step: string,
): Promise<Doc<'completions'>[]> {
  return await ctx.db
    .query('completions')
    .withIndex('by_programId_and_step', (q) => q.eq('programId', programId).eq('step', step))
    // Trainings taken out of the plan may have theirs too.
    .take(MAX_TRAININGS * 5)
}

/** The step the client is at: the first one not finished. Null after the last one. */
export function currentStep(cycle: Cycle, finished: Pick<Doc<'finishedSteps'>, 'step'>[]): string | null {
  const done = new Set(finished.map(({ step }) => step))
  return stepsOf(cycle).find((step) => !done.has(step)) ?? null
}

/**
 * Finishes the current step once each of its trainings is completed or skipped. Call it after
 * anything that can make that true, taking a training out of the plan included.
 */
export async function finishStep(ctx: MutationCtx, clientId: Id<'users'>, program: Doc<'programs'>): Promise<void> {
  const step = currentStep(program.cycle, await finishedSteps(ctx, program._id))
  if (step === null) return
  const trainings = await trainingsIn(ctx, clientId, program)
  const completions = await completionsIn(ctx, program._id, step)
  const isLeft = trainings.some(({ _id }) => !completions.some(({ trainingId }) => trainingId === _id))
  if (trainings.length === 0 || isLeft) return
  const finishedOn = completions.map(({ date }) => date).reduce((last, date) => (date > last ? date : last))
  await ctx.db.insert('finishedSteps', { clientId, programId: program._id, step, finishedOn })
}

/** Throws when a changed cycle has no place for a step that is finished or begun. */
export async function checkNewCycle(ctx: QueryCtx, program: Doc<'programs'>, cycle: Cycle): Promise<void> {
  const steps = new Set(stepsOf(cycle))
  const finished = await finishedSteps(ctx, program._id)
  const current = currentStep(program.cycle, finished)
  const begun = finished.map(({ step }) => step)
  if (current !== null && (await completionsIn(ctx, program._id, current)).length > 0) begun.push(current)
  if (!begun.every((step) => steps.has(step))) throw new ConvexError({ code: 'STEP_BEGUN' })
}
