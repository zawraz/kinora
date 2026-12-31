import type { Doc, Id } from '../_generated/dataModel'
import type { MutationCtx, QueryCtx } from '../_generated/server'
import { currentStep, finishedSteps, isInSpan, stepSpan } from './steps'
import type { ExerciseOrder } from './trainings'

/** An exercise, or the endurance among the exercises. */
export type Item = ExerciseOrder[number]

async function skipsOf(ctx: QueryCtx, trainingId: Id<'trainings'>, step: string): Promise<Doc<'skippedItems'> | null> {
  return await ctx.db
    .query('skippedItems')
    .withIndex('by_trainingId_and_step', (q) => q.eq('trainingId', trainingId).eq('step', step))
    .unique()
}

/** What the client left out of a training in one step. */
export async function skippedIn(ctx: QueryCtx, trainingId: Id<'trainings'>, step: string): Promise<Set<Item>> {
  return new Set((await skipsOf(ctx, trainingId, step))?.items)
}

/** Skips an item of a client's training for one step. Skipped twice, it is there once. */
export async function skipItem(
  ctx: MutationCtx,
  { clientId, trainingId, step, item }: { clientId: Id<'users'>; trainingId: Id<'trainings'>; step: string; item: Item },
): Promise<void> {
  const skips = await skipsOf(ctx, trainingId, step)
  if (!skips) await ctx.db.insert('skippedItems', { clientId, trainingId, step, items: [item] })
  else if (!skips.items.includes(item)) await ctx.db.patch('skippedItems', skips._id, { items: [...skips.items, item] })
}

/** Takes the skip of an item away, if there is one. */
export async function unskipItem(ctx: MutationCtx, trainingId: Id<'trainings'>, step: string, item: Item): Promise<void> {
  const skips = await skipsOf(ctx, trainingId, step)
  if (skips?.items.includes(item)) await ctx.db.patch('skippedItems', skips._id, { items: skips.items.filter((each) => each !== item) })
}

/** The same for the exercise of a result with a new set, when that was done in the step the client is at. */
export async function unskipDone(ctx: MutationCtx, resultId: Id<'results'>): Promise<void> {
  const result = (await ctx.db.get('results', resultId))!
  const exercise = await ctx.db.get('exercises', result.exerciseId)
  const training = exercise && (await ctx.db.get('trainings', exercise.trainingId))
  // Skipping needs a program, so without one there is nothing to take away.
  const program = training?.programId ? await ctx.db.get('programs', training.programId) : null
  if (!training || !program) return
  const step = currentStep(program.cycle, await finishedSteps(ctx, program._id))
  const span = step === null ? null : await stepSpan(ctx, result.clientId, program, step, step)
  if (step !== null && span && isInSpan(result, span)) await unskipItem(ctx, training._id, step, exercise!._id)
}
