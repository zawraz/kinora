import { ConvexError, v } from 'convex/values'
import { mutation } from './_generated/server'
import {
  activeExercises,
  checkExercise,
  MAX_EXERCISES,
  requireExercise,
  requireTraining,
  vExerciseFields,
} from './model/trainings'

export const create = mutation({
  args: { trainingId: v.id('trainings'), fields: vExerciseFields },
  returns: v.id('exercises'),
  handler: async (ctx, { trainingId, fields }) => {
    await requireTraining(ctx, trainingId, 'changePlan')
    const exercises = await activeExercises(ctx, trainingId)
    if (exercises.length >= MAX_EXERCISES) throw new ConvexError({ code: 'TOO_MANY_EXERCISES' })
    return await ctx.db.insert('exercises', { trainingId, ...checkExercise(fields) })
  },
})

export const update = mutation({
  args: { id: v.id('exercises'), fields: vExerciseFields },
  returns: v.null(),
  handler: async (ctx, { id, fields }) => {
    await requireExercise(ctx, id, 'changePlan')
    await ctx.db.patch('exercises', id, checkExercise(fields))
    return null
  },
})

/** Takes an exercise out of its training. Its results stay in the database. */
export const remove = mutation({
  args: { id: v.id('exercises') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    await requireExercise(ctx, id, 'changePlan')
    await ctx.db.patch('exercises', id, { endedAt: Date.now() })
    return null
  },
})
