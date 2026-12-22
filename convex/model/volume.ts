import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { stepsOf } from './cycles'
import { completionsIn } from './programs'
import { finishedSteps } from './steps'

/** Far more results than one person enters on one day. */
const MAX_DAY_RESULTS = 100

/**
 * What a client lifted in a step: kg × reps, added up set by set, over the trainings they completed
 * in it. A training's results are the ones from the day it was completed. Exercises counted in
 * seconds, sets without a weight and sets a machine helped with don't count. Null without a single
 * set that counts.
 */
export async function volumeOf(
  ctx: QueryCtx,
  { clientId, programId, step }: Pick<Doc<'finishedSteps'>, 'clientId' | 'programId' | 'step'>,
): Promise<number | null> {
  const completed = (await completionsIn(ctx, programId, step)).filter(({ isSkipped }) => !isSkipped)
  const trainingsOn = new Map<string, Set<Id<'trainings'>>>()
  for (const { date, trainingId } of completed) {
    trainingsOn.set(date, (trainingsOn.get(date) ?? new Set()).add(trainingId))
  }

  let total: number | null = null
  for (const [date, trainings] of trainingsOn) {
    const results = await ctx.db
      .query('results')
      .withIndex('by_clientId_and_date', (q) => q.eq('clientId', clientId).eq('date', date))
      .take(MAX_DAY_RESULTS)
    for (const { exerciseId, sets } of results) {
      const exercise = await ctx.db.get('exercises', exerciseId)
      if (!exercise || exercise.measure !== 'reps' || !trainings.has(exercise.trainingId)) continue
      for (const { amount, kg } of sets) {
        if (kg !== null && kg > 0) total = (total ?? 0) + kg * amount
      }
    }
  }
  return total
}

/**
 * The step the client finished and hasn't seen the summary of yet, with its volume and the one of
 * the step before it in the same plan. Null when there is none.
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
  const before = (await finishedSteps(ctx, program._id)).find(({ step }) => step === steps[place - 1])
  return {
    id: finished._id,
    kind: program.cycle.kind,
    number: place + 1,
    all: steps.length,
    volume: await volumeOf(ctx, finished),
    previous: before ? await volumeOf(ctx, before) : null,
  }
}
