import { ConvexError, v } from 'convex/values'
import type { Doc } from './_generated/dataModel'
import { mutation, type MutationCtx } from './_generated/server'
import { requireOwn } from './model/ownExercises'
import { touchPlanOf } from './model/planEdits'
import {
  checkExercise,
  MAX_EXERCISES,
  requireExercise,
  requireTraining,
  UNSAVED,
  vSentExercise,
  type PlanFields,
} from './model/trainings'
import { isSame, keptExercises, planOrder, planTraining } from './model/unsaved'

// In a plan that a client follows, all of these wait until the coach saves it; see model/unsaved.ts.

/** Notes on a training that something waits on its exercises. */
async function noteExercises(ctx: MutationCtx, training: Doc<'trainings'>): Promise<void> {
  if (!training.clientId) return
  if (training.endedAt !== UNSAVED) await planTraining(ctx, training._id, { hasExercises: true })
  await touchPlanOf(ctx, training)
}

export const create = mutation({
  args: { trainingId: v.id('trainings'), fields: vSentExercise },
  returns: v.id('exercises'),
  handler: async (ctx, { trainingId, fields }) => {
    const training = await requireTraining(ctx, trainingId, 'changePlan')
    if (training.kind === 'endurance') throw new ConvexError({ code: 'ENDURANCE_TRAINING' })
    if ('ownId' in fields) await requireOwn(ctx, fields.ownId)
    if ((await keptExercises(ctx, trainingId)).length >= MAX_EXERCISES) throw new ConvexError({ code: 'TOO_MANY_EXERCISES' })
    const id = await ctx.db.insert('exercises', {
      trainingId,
      ...checkExercise(fields),
      ...(training.clientId && { endedAt: UNSAVED }),
    })
    await noteExercises(ctx, training)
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
    const { sets, measure, target, weight, rir, note, load, level, rest } = checkExercise(fields)
    const change = {
      sets,
      measure,
      target,
      note,
      // What an older version of the app says nothing about stays; the effort's target and the rest go with a null.
      ...(weight !== undefined && { weight }),
      ...(level !== undefined && { level }),
      ...(fields.rir !== undefined && { rir }),
      ...(fields.load !== undefined && { load }),
      ...(fields.rest !== undefined && { rest }),
    }
    const training = (await ctx.db.get('trainings', exercise.trainingId))!
    if (training.clientId === undefined || exercise.endedAt === UNSAVED) await ctx.db.patch('exercises', id, change)
    else {
      const now = planOf(exercise)
      const next = planOf({ ...now, ...(exercise.unsaved?.kind === 'changed' && exercise.unsaved.fields), ...change })
      await ctx.db.patch('exercises', id, { unsaved: isSame(next, now) ? undefined : { kind: 'changed', fields: next } })
    }
    await noteExercises(ctx, training)
    return null
  },
})

/** Only what the coach asks for. A weight or a level left empty is the same as none. */
function planOf({ sets, measure, target, weight, rir, note, load, level, rest }: PlanFields): PlanFields {
  return {
    sets,
    measure,
    target,
    note,
    weight: weight ?? '',
    ...(load && { load }),
    ...(level && { level }),
    ...(rest && { rest }),
    ...(rir && { rir }),
  }
}

/** Takes an exercise out of its training. Its results stay in the database. */
export const remove = mutation({
  args: { id: v.id('exercises') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const exercise = await requireExercise(ctx, id, 'changePlan')
    const training = (await ctx.db.get('trainings', exercise.trainingId))!
    if (training.clientId === undefined) await ctx.db.patch('exercises', id, { endedAt: Date.now() })
    // Nobody has done anything of one that was never saved.
    else if (exercise.endedAt === UNSAVED) {
      await ctx.db.delete('exercises', id)
      const order = training.unsaved?.exerciseOrder
      if (order) await planOrder(ctx, training, order)
    }
    else await ctx.db.patch('exercises', id, { unsaved: { kind: 'removed' } })
    await noteExercises(ctx, training)
    return null
  },
})
