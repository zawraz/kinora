import { ConvexError, v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { mutation, query, type QueryCtx } from './_generated/server'
import { BODY_PARTS, currentParts, vBodyPart, type BodyPart } from './model/bodyParts'
import { hasComments } from './model/comments'
import { addDays, checkDate } from './model/dates'
import { vRole } from './model/roles'
import {
  activeExercises,
  activeTrainings,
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
  /** Oldest first. */
  results: v.array(vResult),
  hasComments: v.boolean(),
})
const vTraining = v.object({
  id: v.id('trainings'),
  name: v.string(),
  color: vTrainingColor,
  /** On the training itself, not on its exercises. */
  hasComments: v.boolean(),
  exercises: v.array(vExercise),
})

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
      trainings: v.array(vTraining),
      week: v.object({ sets: v.number(), bodyParts: v.array(v.object({ part: vBodyPart, sets: v.number() })) }),
    }),
  ),
  handler: async (ctx, args) => {
    const clientId = ctx.db.normalizeId('users', args.clientId)
    const access = clientId && (await trainingClient(ctx, clientId))
    if (!access) return null
    const { client, viewer } = access

    const trainings = await activeTrainings(ctx, client._id)
    return {
      id: client._id,
      name: client.name ?? null,
      viewer,
      week: await weekOf(ctx, client._id, args.weekStart),
      trainings: await Promise.all(
        trainings.map(async (training) => ({
          id: training._id,
          name: training.name,
          color: training.color,
          hasComments: await hasComments(ctx, training._id),
          exercises: await Promise.all(
            (await activeExercises(ctx, training._id)).map((exercise) => withResults(ctx, exercise)),
          ),
        })),
      ),
    }
  },
})

async function withResults(ctx: QueryCtx, exercise: Doc<'exercises'>) {
  const { _id, name, sets, measure, target, note, libraryId } = exercise
  const bodyParts = currentParts(exercise.bodyParts)
  const newest = await ctx.db
    .query('results')
    .withIndex('by_exerciseId_and_date', (q) => q.eq('exerciseId', _id))
    .order('desc')
    .take(MAX_RESULTS_SHOWN)
  const results = newest.reverse().map((result) => ({ id: result._id, date: result.date, sets: result.sets }))
  return {
    id: _id,
    name,
    sets,
    measure,
    target,
    note,
    bodyParts,
    libraryId,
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
      // Exercises removed from the plan since then still count: the work was done.
      exerciseIds.map(async (id) => [id, currentParts((await ctx.db.get('exercises', id))?.bodyParts ?? [])] as const),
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

export const create = mutation({
  args: { clientId: v.id('users'), name: v.string() },
  returns: v.id('trainings'),
  handler: async (ctx, { clientId, name }) => {
    await requireTrainingClient(ctx, clientId, 'changePlan')
    const trainings = await activeTrainings(ctx, clientId)
    if (trainings.length >= MAX_TRAININGS) throw new ConvexError({ code: 'TOO_MANY_TRAININGS' })
    return await ctx.db.insert('trainings', { clientId, name: checkName(name), color: nextColor(trainings) })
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
    await requireTraining(ctx, id, 'changePlan')
    await ctx.db.patch('trainings', id, { endedAt: Date.now() })
    return null
  },
})
