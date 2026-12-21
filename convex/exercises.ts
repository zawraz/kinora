import { ConvexError, v } from 'convex/values'
import { mutation } from './_generated/server'
import { requireOwn } from './model/ownExercises'
import {
  activeExercises,
  checkExercise,
  MAX_EXERCISES,
  requireExercise,
  requireTraining,
  vAnyExercise,
} from './model/trainings'

export const create = mutation({
  args: { trainingId: v.id('trainings'), fields: vAnyExercise },
  returns: v.id('exercises'),
  handler: async (ctx, { trainingId, fields }) => {
    await requireTraining(ctx, trainingId, 'changePlan')
    if ('ownId' in fields) await requireOwn(ctx, fields.ownId)
    const exercises = await activeExercises(ctx, trainingId)
    if (exercises.length >= MAX_EXERCISES) throw new ConvexError({ code: 'TOO_MANY_EXERCISES' })
    return await ctx.db.insert('exercises', { trainingId, ...checkExercise(fields) })
  },
})

/** Changes an exercise in its training. It can't become another one: its results are about this one. */
export const update = mutation({
  args: { id: v.id('exercises'), fields: vAnyExercise },
  returns: v.null(),
  handler: async (ctx, { id, fields }) => {
    const exercise = await requireExercise(ctx, id, 'changePlan')
    const ownId = 'ownId' in fields ? fields.ownId : undefined
    if (ownId !== ('ownId' in exercise ? exercise.ownId : undefined)) throw new ConvexError({ code: 'OTHER_EXERCISE' })
    if (ownId !== undefined) await requireOwn(ctx, ownId)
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
