import { ConvexError, v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server'
import { BODY_PARTS, vBodyPart, type BodyPart } from './model/bodyParts'
import { activeCoaching } from './model/coachings'
import { hasComments } from './model/comments'
import { DEFAULT_CYCLE, stepsOf, vCycle } from './model/cycles'
import { addDays, checkDate } from './model/dates'
import { bodyPartsOf, whatIs } from './model/ownExercises'
import {
  activeProgram,
  completionsIn,
  currentStep,
  ensureProgram,
  finishedSteps,
  finishStep,
  trainingsIn,
} from './model/programs'
import { vRole } from './model/roles'
import {
  activeExercises,
  checkName,
  MAX_TRAININGS,
  nextColor,
  requireTraining,
  requireTrainingClient,
  trainingClient,
  vExerciseFields,
  vSet,
  vTrainingColor,
} from './model/trainings'

/** The newest results of an exercise that a screen shows: a year of weekly training. */
const MAX_RESULTS_SHOWN = 52
/** Far more results than one person has in a week. */
const MAX_WEEK_RESULTS = 500

const vResult = v.object({ id: v.id('results'), date: v.string(), sets: v.array(vSet) })
const vExercise = vExerciseFields.extend({
  id: v.id('exercises'),
  /** Set for one of the coach's own exercises: how to do it is there, not in the library. */
  ownId: v.optional(v.id('ownExercises')),
  /**
   * Why there is no name, nor anything else about what the exercise is: its coach deleted it, or it
   * is another coach's, from before the client changed coaches.
   */
  missing: v.optional(v.union(v.literal('deleted'), v.literal('private'))),
  /** Oldest first. */
  results: v.array(vResult),
  hasComments: v.boolean(),
})
const vTraining = v.object({
  id: v.id('trainings'),
  name: v.string(),
  color: vTrainingColor,
  /** What the client decided about it in the step that is shown, and when; null while it is open. */
  decision: v.union(v.null(), v.object({ isSkipped: v.boolean(), date: v.string() })),
  /** On the training itself, not on its exercises. */
  hasComments: v.boolean(),
  exercises: v.array(vExercise),
})

const vStep = v.object({ key: v.string(), finishedOn: v.union(v.string(), v.null()) })

/**
 * Everything on a client's page; null unless the signed-in user is that client or their coach. `weekStart` is
 * the first day of the week for the body map. The id comes from the page's address, so it may be
 * anything.
 */
export const ofClient = query({
  args: { clientId: v.string(), weekStart: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      id: v.id('users'),
      name: v.union(v.string(), v.null()),
      /** Whether it is the client looking, or their coach. */
      viewer: vRole,
      cycle: vCycle,
      steps: v.array(vStep),
      /** The step the client is at; null after the last one. */
      current: v.union(v.string(), v.null()),
      /** The step whose decisions are shown: the current one, or the last one after it. */
      shown: v.string(),
      trainings: v.array(vTraining),
      week: v.object({ sets: v.number(), bodyParts: v.array(v.object({ part: vBodyPart, sets: v.number() })) }),
    }),
  ),
  handler: async (ctx, args) => {
    const clientId = ctx.db.normalizeId('users', args.clientId)
    const access = clientId && (await trainingClient(ctx, clientId))
    if (!access) return null
    const { client, viewer } = access

    const program = await activeProgram(ctx, client._id)
    const cycle = program?.cycle ?? DEFAULT_CYCLE
    const finished = program ? await finishedSteps(ctx, program._id) : []
    const steps = stepsOf(cycle)
    const current = currentStep(cycle, finished)
    const shown = current ?? steps.at(-1)!
    const completions = program ? await completionsIn(ctx, program._id, shown) : []
    const decisionOn = (id: Id<'trainings'>) => {
      const decided = completions.find(({ trainingId }) => trainingId === id)
      return decided ? { isSkipped: decided.isSkipped ?? false, date: decided.date } : null
    }
    const trainings = await trainingsIn(ctx, client._id, program)
    const coachId = (await activeCoaching(ctx, client._id))?.coachId
    return {
      id: client._id,
      name: client.name ?? null,
      viewer,
      cycle,
      steps: steps.map((key) => ({ key, finishedOn: finished.find(({ step }) => step === key)?.finishedOn ?? null })),
      current,
      shown,
      week: await weekOf(ctx, client._id, args.weekStart),
      trainings: await Promise.all(
        trainings.map(async (training) => ({
          id: training._id,
          name: training.name,
          color: training.color,
          decision: decisionOn(training._id),
          hasComments: await hasComments(ctx, training._id),
          exercises: await Promise.all(
            (await activeExercises(ctx, training._id)).map((exercise) => withResults(ctx, exercise, coachId)),
          ),
        })),
      ),
    }
  },
})

async function withResults(ctx: QueryCtx, exercise: Doc<'exercises'>, coachId: Id<'users'> | undefined) {
  const { _id, sets, measure, target, note } = exercise
  const newest = await ctx.db
    .query('results')
    .withIndex('by_exerciseId_and_date', (q) => q.eq('exerciseId', _id))
    .order('desc')
    .take(MAX_RESULTS_SHOWN)
  const results = newest.reverse().map((result) => ({ id: result._id, date: result.date, sets: result.sets }))
  return {
    id: _id,
    ...(await whatIs(ctx, exercise, coachId)),
    sets,
    measure,
    target,
    note,
    results,
    hasComments: await hasComments(ctx, exercise.trainingId, _id),
  }
}

/** How many sets the client did in the week starting that day, and how many for each body part. */
async function weekOf(ctx: QueryCtx, clientId: Id<'users'>, weekStart: string) {
  const from = checkDate(weekStart)
  const results = await ctx.db
    .query('results')
    .withIndex('by_clientId_and_date', (q) =>
      q.eq('clientId', clientId).gte('date', from).lt('date', addDays(from, 7)),
    )
    .take(MAX_WEEK_RESULTS)
  const exerciseIds = [...new Set(results.map((result) => result.exerciseId))]
  const partsOf = new Map(
    await Promise.all(
      // Exercises removed from the plan or deleted since then still count: the work was done.
      exerciseIds.map(async (id) => {
        const exercise = await ctx.db.get('exercises', id)
        return [id, exercise ? await bodyPartsOf(ctx, exercise) : []] as const
      }),
    ),
  )

  const setsOf = (part: BodyPart) =>
    results.reduce(
      (sum, result) => sum + (partsOf.get(result.exerciseId)?.includes(part) ? result.sets.length : 0),
      0,
    )
  return {
    sets: results.reduce((sum, result) => sum + result.sets.length, 0),
    bodyParts: BODY_PARTS.map((part) => ({ part, sets: setsOf(part) })),
  }
}

/** What the client says about a training in the step they are at. The step goes on once all are decided. */
async function decide(
  ctx: MutationCtx,
  { id, step, date, isSkipped }: { id: Id<'trainings'>; step: string; date: string; isSkipped: boolean },
): Promise<void> {
  const training = await requireTraining(ctx, id, 'complete')
  checkDate(date)
  const program = await ensureProgram(ctx, training.clientId)
  const decided = (await completionsIn(ctx, program._id, step)).find(({ trainingId }) => trainingId === id)
  // Pressed twice: the first one counts, also when it has finished the step.
  if (decided && (isSkipped || !decided.isSkipped)) return
  if (step !== currentStep(program.cycle, await finishedSteps(ctx, program._id))) {
    throw new ConvexError({ code: 'NOT_THIS_STEP' })
  }
  // A skipped training can still be done while the step lasts.
  if (decided) await ctx.db.patch('completions', decided._id, { isSkipped: false, date })
  else {
    const { clientId } = training
    await ctx.db.insert('completions', { clientId, trainingId: id, programId: program._id, step, isSkipped, date })
  }
  await finishStep(ctx, training.clientId, program)
}

const vDecision = { id: v.id('trainings'), step: v.string(), date: v.string() }

/** The client says that they are done with a training, whatever they left out of it. */
export const complete = mutation({
  args: vDecision,
  returns: v.null(),
  handler: async (ctx, args) => {
    await decide(ctx, { ...args, isSkipped: false })
    return null
  },
})

/** The client leaves a training out of this step. */
export const skip = mutation({
  args: vDecision,
  returns: v.null(),
  handler: async (ctx, args) => {
    await decide(ctx, { ...args, isSkipped: true })
    return null
  },
})

export const create = mutation({
  args: { clientId: v.id('users'), name: v.string() },
  returns: v.id('trainings'),
  handler: async (ctx, { clientId, name }) => {
    await requireTrainingClient(ctx, clientId, 'changePlan')
    const program = await ensureProgram(ctx, clientId)
    const trainings = await trainingsIn(ctx, clientId, program)
    if (trainings.length >= MAX_TRAININGS) throw new ConvexError({ code: 'TOO_MANY_TRAININGS' })
    return await ctx.db.insert('trainings', {
      clientId,
      programId: program._id,
      name: checkName(name),
      color: nextColor(trainings),
    })
  },
})

export const rename = mutation({
  args: { id: v.id('trainings'), name: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, name }) => {
    await requireTraining(ctx, id, 'changePlan')
    await ctx.db.patch('trainings', id, { name: checkName(name) })
    return null
  },
})

/** Takes a training out of the client's plan. Its exercises and results stay in the database. */
export const remove = mutation({
  args: { id: v.id('trainings') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const { clientId } = await requireTraining(ctx, id, 'changePlan')
    await ctx.db.patch('trainings', id, { endedAt: Date.now() })
    // It may have been the only one left in this step.
    const program = await activeProgram(ctx, clientId)
    if (program) await finishStep(ctx, clientId, program)
    return null
  },
})
