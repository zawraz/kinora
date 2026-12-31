import { ConvexError, v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { mutation, type QueryCtx } from './_generated/server'
import { checkEnteredDate } from './model/dates'
import { unskipDone } from './model/skips'
import { checkSets, requireClientTraining, requireExercise, requireTrainingClient, trainingClient, vSentSet } from './model/trainings'

/** The result, when the signed-in user may change it. Someone else's is like none at all. */
async function requireResult(ctx: QueryCtx, id: Id<'results'>): Promise<Doc<'results'>> {
  const result = await ctx.db.get('results', id)
  if (!result || !(await trainingClient(ctx, result.clientId))) throw new ConvexError({ code: 'RESULT_NOT_FOUND' })
  // Also of an earlier plan: its results show in the graphs of the current one.
  await requireTrainingClient(ctx, result.clientId, 'enterResults')
  return result
}

/** Records the sets done of one exercise on one day. */
export const create = mutation({
  args: { exerciseId: v.id('exercises'), date: v.string(), sets: v.array(vSentSet) },
  returns: v.id('results'),
  handler: async (ctx, { exerciseId, date, sets }) => {
    const { trainingId, lineId } = await requireExercise(ctx, exerciseId, 'enterResults')
    const { clientId } = await requireClientTraining(ctx, trainingId, 'enterResults')
    const id = await ctx.db.insert('results', {
      clientId,
      exerciseId,
      lineId,
      date: checkEnteredDate(date),
      sets: checkSets(sets),
    })
    await unskipDone(ctx, id)
    return id
  },
})

export const update = mutation({
  args: { id: v.id('results'), date: v.string(), sets: v.array(vSentSet) },
  returns: v.null(),
  handler: async (ctx, { id, date, sets }) => {
    const result = await requireResult(ctx, id)
    await ctx.db.patch('results', id, {
      // One from before there was an earliest day can keep its own.
      date: date === result.date ? date : checkEnteredDate(date),
      sets: checkSets(sets, result.sets),
    })
    // Correcting a set doesn't go on with the exercise.
    if (sets.length > result.sets.length) await unskipDone(ctx, id)
    return null
  },
})

/** Deletes a result for good. */
export const remove = mutation({
  args: { id: v.id('results') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    await requireResult(ctx, id)
    await ctx.db.delete('results', id)
    return null
  },
})
