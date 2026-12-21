import { ConvexError, v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { mutation, type QueryCtx } from './_generated/server'
import { checkDate } from './model/dates'
import { checkSets, requireExercise, requireTraining, vSet } from './model/trainings'

/** The result, when the signed-in user may change it. */
async function requireResult(ctx: QueryCtx, id: Id<'results'>): Promise<Doc<'results'>> {
  const result = await ctx.db.get('results', id)
  if (!result) throw new ConvexError({ code: 'RESULT_NOT_FOUND' })
  await requireExercise(ctx, result.exerciseId, 'enterResults')
  return result
}

/** Records the sets done of one exercise on one day. */
export const create = mutation({
  args: { exerciseId: v.id('exercises'), date: v.string(), sets: v.array(vSet) },
  returns: v.id('results'),
  handler: async (ctx, { exerciseId, date, sets }) => {
    const { trainingId } = await requireExercise(ctx, exerciseId, 'enterResults')
    const { clientId } = await requireTraining(ctx, trainingId, 'enterResults')
    return await ctx.db.insert('results', { clientId, exerciseId, date: checkDate(date), sets: checkSets(sets) })
  },
})

export const update = mutation({
  args: { id: v.id('results'), date: v.string(), sets: v.array(vSet) },
  returns: v.null(),
  handler: async (ctx, { id, date, sets }) => {
    await requireResult(ctx, id)
    await ctx.db.patch('results', id, { date: checkDate(date), sets: checkSets(sets) })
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
