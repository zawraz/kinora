import { ConvexError, v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { checkPastDate } from './model/dates'
import { checkDone, checkParts, vDone, vPart } from './model/endurance'
import { lastEndurance, lineOfTraining } from './model/enduranceResults'
import { changeTraining } from './model/planEdits'
import { touch } from './model/unsaved'
import { requireCoach } from './model/users'
import { stepsOf } from './model/cycles'
import { completionsIn, decide, ensureProgram, insertTraining, microcycleAt, requirePlan, vPlanOf } from './model/programs'
import { unskipItem } from './model/skips'
import { currentStep, finishedSteps } from './model/steps'
import { canSeeTraining, checkName, ENDURANCE, preparedProgram, requireTraining, requireTrainingClient, trainingClient } from './model/trainings'

/**
 * The client's last endurance training, for a new one in this plan to start from. Null when there is
 * none, in a template, and for anyone but the coach.
 */
export const last = query({
  args: { plan: vPlanOf },
  returns: v.union(
    v.null(),
    v.object({
      trainingId: v.id('trainings'),
      name: v.string(),
      parts: v.array(vPart),
      /** The day it was last done; null when it only waits in the plan. */
      date: v.union(v.string(), v.null()),
    }),
  ),
  handler: async (ctx, { plan }) => {
    const clientId = 'clientId' in plan ? plan.clientId : (await preparedProgram(ctx, plan.programId))?.clientId
    if (!clientId || (await trainingClient(ctx, clientId))?.viewer !== 'coach') return null
    return await lastEndurance(ctx, clientId)
  },
})

/** Adds an endurance training to a client's plan, or to one being prepared; in a periodized plan, to one of its steps. */
export const create = mutation({
  args: {
    plan: vPlanOf,
    name: v.string(),
    step: v.optional(v.string()),
    parts: v.array(vPart),
    /** The training it started as a copy of: their results go on together. */
    from: v.optional(v.id('trainings')),
  },
  returns: v.id('trainings'),
  handler: async (ctx, { plan, name, step = '', parts, from }) => {
    const program = await requirePlan(ctx, plan)
    const source = from && (await ctx.db.get('trainings', from))
    // Only of the same client: nobody goes on from someone else's results.
    const isTheirs = source?.clientId !== undefined && source.clientId === program.clientId
    const id = await insertTraining(ctx, program, step, {
      name: checkName(name),
      kind: 'endurance',
      parts: checkParts(parts),
      lineId: isTheirs ? lineOfTraining(source) : undefined,
    })
    if (program.state === 'active') await touch(ctx, program._id, (await requireCoach(ctx))._id)
    return id
  },
})

/**
 * Changes the parts of an endurance training, or the endurance section of a strength training, which
 * this also adds and, with null, takes out. Its results stay in the database.
 */
export const update = mutation({
  args: { id: v.id('trainings'), name: v.optional(v.string()), parts: v.union(v.array(vPart), v.null()) },
  returns: v.null(),
  handler: async (ctx, { id, name, parts }) => {
    const training = await requireTraining(ctx, id, 'changePlan')
    if (parts === null && training.kind === 'endurance') throw new ConvexError({ code: 'INVALID_PARTS' })
    await changeTraining(ctx, training, {
      parts: parts && checkParts(parts),
      ...(name !== undefined && { name: checkName(name) }),
    })
    return null
  },
})

/**
 * Records what a client did of a training's endurance, in place of what is there for that day of the
 * step. With `isComplete` it completes the training too, when that is still to do.
 *
 * The client may have done it while the coach changed the plan. It is never refused for that: then it
 * is only a result, and the answer says that the training wasn't completed.
 */
export const save = mutation({
  args: { id: v.id('trainings'), step: v.string(), date: v.string(), done: vDone, isComplete: v.boolean() },
  returns: v.object({
    isCompleted: v.boolean(),
    /** Whether the training is no longer in the plan the client follows. */
    isGone: v.boolean(),
  }),
  handler: async (ctx, { id, step, date, done, isComplete }) => {
    const training = await ctx.db.get('trainings', id)
    // In a plan being prepared there is nothing to do yet, and someone else's is like none at all.
    if (!training?.clientId || !(await canSeeTraining(ctx, training))) throw new ConvexError({ code: 'TRAINING_NOT_FOUND' })
    const { clientId } = training
    await requireTrainingClient(ctx, clientId, isComplete ? 'complete' : 'enterResults')
    const fields = checkDone(done)

    const program = training.programId ? await ctx.db.get('programs', training.programId) : await ensureProgram(ctx, clientId)
    const isStep =
      !!program && stepsOf(program.cycle).includes(step) && microcycleAt(program.cycle, step) === training.microcycle
    const known = isStep ? step : undefined
    const saved = await ctx.db
      .query('enduranceResults')
      .withIndex('by_trainingId_and_step_and_date', (q) => q.eq('trainingId', id).eq('step', known).eq('date', date))
      .first()
    // One from before this was checked can keep its own, to be corrected.
    if (!saved) checkPastDate(date)
    const row = {
      clientId,
      trainingId: id,
      lineId: lineOfTraining(training),
      step: known,
      date,
      isSection: training.kind !== 'endurance',
      ...fields,
    }
    if (saved) await ctx.db.replace('enduranceResults', saved._id, row)
    else await ctx.db.insert('enduranceResults', row)
    if (known !== undefined) await unskipItem(ctx, id, known, ENDURANCE)

    const isOpen =
      isStep &&
      program.state === 'active' &&
      training.endedAt === undefined &&
      step === currentStep(program.cycle, await finishedSteps(ctx, program._id))
    if (isComplete && isOpen) await decide(ctx, { id, step, date, isSkipped: false })
    // Sent again after an answer that got lost, it may be completed already.
    const decisions = isStep ? await completionsIn(ctx, program._id, step) : []
    return {
      isCompleted: decisions.some(({ trainingId, isSkipped }) => trainingId === id && !isSkipped),
      isGone: training.endedAt !== undefined || program?.state !== 'active',
    }
  },
})
