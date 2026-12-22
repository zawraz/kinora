import { ConvexError, v } from 'convex/values'
import type { Id } from './_generated/dataModel'
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server'
import { BODY_PARTS, vBodyPart, type BodyPart } from './model/bodyParts'
import { activeCoaching } from './model/coachings'
import { DEFAULT_CYCLE, stepsOf, vCycle } from './model/cycles'
import { addDays, checkDate } from './model/dates'
import { bodyPartsOf } from './model/ownExercises'
import {
  activeProgram,
  checkOpenStep,
  checkRoom,
  completionsIn,
  copyPreviousStep,
  countTrainings,
  ensureProgram,
  finishStep,
  microcycleAt,
  programFor,
  requirePlan,
  trainingsIn,
  trainingsInStep,
  vPlanOf,
} from './model/programs'
import { noteChange, type PlanChange } from './model/planChanges'
import { vRole } from './model/roles'
import { showTrainings, vShownTraining, vStep } from './model/shownTrainings'
import { currentStep, finishedSteps, stepSpan } from './model/steps'
import {
  activeExercises,
  checkName,
  MAX_TRAININGS,
  nextColor,
  requireClientTraining,
  requireTraining,
  trainingClient,
} from './model/trainings'
import { requireCoach, requireUser } from './model/users'
import { unseenSummary } from './model/volume'

/** Far more results than one person has in a week. */
const MAX_WEEK_RESULTS = 500

/**
 * Everything on a client's page; null unless the signed-in user is that client or their coach. `weekStart` is
 * the first day of the week for the body map. The id comes from the page's address, so it may be
 * anything.
 */
export const ofClient = query({
  args: {
    clientId: v.string(),
    weekStart: v.string(),
    /** The step to show; the one the client is at when missing or gone. */
    step: v.optional(v.string()),
  },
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
      /** The step whose trainings are here: the one asked for, the current one, or the last one after it. */
      shown: v.string(),
      /** Plans the coach is preparing for this client, or has ready for later. Only the coach is told. */
      draft: v.union(v.id('programs'), v.null()),
      next: v.union(v.id('programs'), v.null()),
      trainings: v.array(vShownTraining),
      week: v.object({ sets: v.number(), bodyParts: v.array(v.object({ part: vBodyPart, sets: v.number() })) }),
      /**
       * A step the client finished and hasn't looked back on yet: where it was in its cycle, and
       * what they lifted in it and in the step before, kg × reps. Only the client is told.
       */
      summary: v.union(
        v.null(),
        v.object({
          id: v.id('finishedSteps'),
          kind: v.union(v.literal('simple'), v.literal('periodized')),
          number: v.number(),
          all: v.number(),
          volume: v.union(v.number(), v.null()),
          previous: v.union(v.number(), v.null()),
        }),
      ),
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
    const shown = steps.find((step) => step === args.step) ?? current ?? steps.at(-1)!
    const completions = program ? await completionsIn(ctx, program._id, shown) : []
    const all = await trainingsIn(ctx, client._id, program)
    const counts = countTrainings(cycle, all)
    const trainings = all.filter(({ microcycle }) => microcycle === microcycleAt(cycle, shown))
    const coachId = (await activeCoaching(ctx, client._id))?.coachId
    const prepared = async (state: 'draft' | 'next') => {
      const plan = viewer === 'coach' ? await programFor(ctx, client._id, state) : null
      // One left by an earlier coach isn't this one's to open.
      return plan && plan.coachId === coachId ? plan._id : null
    }
    return {
      id: client._id,
      name: client.name ?? null,
      viewer,
      cycle,
      steps: steps.map((key) => ({
        key,
        finishedOn: finished.find(({ step }) => step === key)?.finishedOn ?? null,
        trainings: counts.get(key)!,
      })),
      current,
      shown,
      week: await weekOf(ctx, client._id, args.weekStart),
      summary: viewer === 'client' ? await unseenSummary(ctx, client._id) : null,
      draft: await prepared('draft'),
      next: await prepared('next'),
      trainings: await showTrainings(ctx, trainings, {
        clientId: client._id,
        coachId,
        completions,
        span: await stepSpan(ctx, client._id, program, shown, current),
      }),
    }
  },
})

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
  const training = await requireClientTraining(ctx, id, 'complete')
  checkDate(date)
  const program = await ensureProgram(ctx, training.clientId)
  const decided = (await completionsIn(ctx, program._id, step)).find(({ trainingId }) => trainingId === id)
  // Pressed twice: the first one counts, also when it has finished the step.
  if (decided && (isSkipped || !decided.isSkipped)) return
  const isOfStep = training.microcycle === microcycleAt(program.cycle, step)
  if (!isOfStep || step !== currentStep(program.cycle, await finishedSteps(ctx, program._id))) {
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

/** The client has seen the summary of a step they finished, and goes on to the next one. */
export const seeSummary = mutation({
  args: { id: v.id('finishedSteps') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const user = await requireUser(ctx)
    const finished = await ctx.db.get('finishedSteps', id)
    if (!finished || finished.clientId !== user._id) throw new ConvexError({ code: 'NOT_FOUND' })
    if (finished.isUnseen) await ctx.db.patch('finishedSteps', id, { isUnseen: undefined })
    return null
  },
})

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

/** Tells the client with the next review what happened to a training. */
async function noteTraining(ctx: MutationCtx, id: Id<'trainings'>, kind: PlanChange['kind']): Promise<void> {
  const training = await ctx.db.get('trainings', id)
  if (training) await noteChange(ctx, training, { kind, what: 'training', name: training.name, subject: id })
}

/** Adds a training to a client's plan, or to one being prepared. In a periodized plan, to one of its steps. */
export const create = mutation({
  args: { plan: vPlanOf, name: v.string(), step: v.optional(v.string()) },
  returns: v.id('trainings'),
  handler: async (ctx, { plan, name, step = '' }) => {
    const program = await requirePlan(ctx, plan)
    if (program.cycle.kind === 'periodized') await checkOpenStep(ctx, program, step)
    const trainings = await trainingsInStep(ctx, program, step)
    if (trainings.length >= MAX_TRAININGS) throw new ConvexError({ code: 'TOO_MANY_TRAININGS' })
    await checkRoom(ctx, program, 1)
    const id = await ctx.db.insert('trainings', {
      // On an active plan only; see the schema.
      clientId: program.state === 'active' ? program.clientId : undefined,
      programId: program._id,
      name: checkName(name),
      color: nextColor(trainings),
      microcycle: microcycleAt(program.cycle, step),
    })
    await noteTraining(ctx, id, 'added')
    return id
  },
})

/**
 * Puts a training's exercises in a new order. The client may do it too: the order is the training's,
 * so the coach sees it as well. `order` has every exercise still in the training, once.
 */
export const reorder = mutation({
  args: { id: v.id('trainings'), order: v.array(v.id('exercises')) },
  returns: v.null(),
  handler: async (ctx, { id, order }) => {
    await requireTraining(ctx, id, 'reorder')
    const ids = new Set((await activeExercises(ctx, id)).map(({ _id }) => _id))
    const isEveryOnce = order.length === ids.size && order.every((each) => ids.has(each)) && new Set(order).size === ids.size
    if (!isEveryOnce) throw new ConvexError({ code: 'OTHER_EXERCISES' })
    await ctx.db.patch('trainings', id, { exerciseOrder: order })
    return null
  },
})

/** Fills an empty microcycle with the trainings of the one before it, to change from there. */
export const copyPrevious = mutation({
  args: { plan: vPlanOf, step: v.string() },
  returns: v.null(),
  handler: async (ctx, { plan, step }) => {
    const program = await requirePlan(ctx, plan)
    await copyPreviousStep(ctx, program, step, (await requireCoach(ctx))._id)
    return null
  },
})

export const rename = mutation({
  args: { id: v.id('trainings'), name: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, name }) => {
    await requireTraining(ctx, id, 'changePlan')
    await ctx.db.patch('trainings', id, { name: checkName(name) })
    await noteTraining(ctx, id, 'changed')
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
    await noteTraining(ctx, id, 'removed')
    // It may have been the only one left in this step.
    const program = clientId && (await activeProgram(ctx, clientId))
    if (program) await finishStep(ctx, clientId, program)
    return null
  },
})
