import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { countSets, workIn } from './bodySets'
import { stepsOf } from './cycles'
import { completionsIn } from './programs'

/** Far more results than one person enters on one day. */
const MAX_DAY_RESULTS = 100

/**
 * The results of the trainings a client completed in a step. A training's results are the ones from
 * the day it was completed.
 */
async function resultsIn(ctx: QueryCtx, { clientId, programId, step }: Doc<'finishedSteps'>) {
  const completed = (await completionsIn(ctx, programId, step)).filter(({ isSkipped }) => !isSkipped)
  const trainingsOn = new Map<string, Set<Id<'trainings'>>>()
  for (const { date, trainingId } of completed) {
    trainingsOn.set(date, (trainingsOn.get(date) ?? new Set()).add(trainingId))
  }
  const found: Doc<'results'>[] = []
  for (const [date, trainings] of trainingsOn) {
    const results = await ctx.db
      .query('results')
      .withIndex('by_clientId_and_date', (q) => q.eq('clientId', clientId).eq('date', date))
      .take(MAX_DAY_RESULTS)
    for (const result of results) {
      const exercise = await ctx.db.get('exercises', result.exerciseId)
      if (exercise && trainings.has(exercise.trainingId)) found.push(result)
    }
  }
  return found
}

/**
 * The step the client finished and hasn't seen the summary of yet, with the sets it had for each
 * body part. Null when there is none.
 */
export async function unseenSummary(ctx: QueryCtx, clientId: Id<'users'>) {
  const finished = await ctx.db
    .query('finishedSteps')
    .withIndex('by_clientId_and_isUnseen', (q) => q.eq('clientId', clientId).eq('isUnseen', true))
    .first()
  if (!finished) return null
  const program = await ctx.db.get('programs', finished.programId)
  if (!program) return null
  const steps = stepsOf(program.cycle)
  const place = steps.indexOf(finished.step)
  return {
    id: finished._id,
    kind: program.cycle.kind,
    number: place + 1,
    all: steps.length,
    bodyParts: countSets(await workIn(ctx, await resultsIn(ctx, finished))),
  }
}
