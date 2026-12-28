import { ConvexError, v } from 'convex/values'
import type { Id } from './_generated/dataModel'
import { mutation, type MutationCtx } from './_generated/server'
import { requireOwn, whatIs } from './model/ownExercises'
import { noteChange, type PlanChange } from './model/planChanges'
import {
  activeExercises,
  checkExercise,
  MAX_EXERCISES,
  requireExercise,
  requireTraining,
  vSentExercise,
} from './model/trainings'
import { requireUser } from './model/users'

/** Tells the client with the next review what happened to an exercise. */
async function noteExercise(ctx: MutationCtx, id: Id<'exercises'>, kind: PlanChange['kind']): Promise<void> {
  const exercise = await ctx.db.get('exercises', id)
  const training = exercise && (await ctx.db.get('trainings', exercise.trainingId))
  if (!training) return
  const { name } = await whatIs(ctx, exercise, (await requireUser(ctx))._id)
  await noteChange(ctx, training, { kind, what: 'exercise', name, subject: id })
}

export const create = mutation({
  args: { trainingId: v.id('trainings'), fields: vSentExercise },
  returns: v.id('exercises'),
  handler: async (ctx, { trainingId, fields }) => {
    const { kind } = await requireTraining(ctx, trainingId, 'changePlan')
    if (kind === 'endurance') throw new ConvexError({ code: 'ENDURANCE_TRAINING' })
    if ('ownId' in fields) await requireOwn(ctx, fields.ownId)
    const exercises = await activeExercises(ctx, trainingId)
    if (exercises.length >= MAX_EXERCISES) throw new ConvexError({ code: 'TOO_MANY_EXERCISES' })
    const id = await ctx.db.insert('exercises', { trainingId, ...checkExercise(fields) })
    await noteExercise(ctx, id, 'added')
    return id
  },
})

/**
 * Changes what the coach asks for in an exercise of a training. What it is stays: its results are
 * about this one, and only a coach's own exercise has a name and body parts to change, in one place.
 */
export const update = mutation({
  args: { id: v.id('exercises'), fields: vSentExercise },
  returns: v.null(),
  handler: async (ctx, { id, fields }) => {
    const exercise = await requireExercise(ctx, id, 'changePlan')
    const ownId = 'ownId' in fields ? fields.ownId : undefined
    if (ownId !== ('ownId' in exercise ? exercise.ownId : undefined)) throw new ConvexError({ code: 'OTHER_EXERCISE' })
    if (ownId !== undefined) await requireOwn(ctx, ownId)
    const { sets, measure, target, weight, rir, note } = checkExercise(fields)
    await ctx.db.patch('exercises', id, {
      sets,
      measure,
      target,
      note,
      // What an older version of the app says nothing about stays; the effort's target goes with a null.
      ...(weight !== undefined && { weight }),
      ...(fields.rir !== undefined && { rir }),
    })
    await noteExercise(ctx, id, 'changed')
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
    await noteExercise(ctx, id, 'removed')
    return null
  },
})
