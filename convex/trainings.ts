import { ConvexError, v } from 'convex/values'
import type { Id } from './_generated/dataModel'
import { mutation, query, type QueryCtx } from './_generated/server'
import { vBodyPart } from './model/bodyParts'
import { countSets, workIn } from './model/bodySets'
import { activeCoaching } from './model/coachings'
import { DEFAULT_CYCLE, stepsOf, vCycle } from './model/cycles'
import {
  activeProgram,
  checkOpenStep,
  completionsIn,
  copyPreviousStep,
  countTrainings,
  decide,
  ensureProgram,
  insertTraining,
  microcycleAt,
  programFor,
  requirePlan,
  trainingsIn,
  vPlanOf,
} from './model/programs'
import { pacesOf } from './model/enduranceResults'
import { vPaces } from './model/endurance'
import { vPlanChange } from './model/planChanges'
import { levelTestsOf, pacesWith, vLevelTests } from './model/tests'
import { newRecordings } from './model/recordings'
import { vRole } from './model/roles'
import { showTrainings, vShownTraining, vStep } from './model/shownTrainings'
import { skipItem as leaveOut } from './model/skips'
import { currentStep, finishedSteps, stepResults, stepSpan, type StepSpan } from './model/steps'
import {
  activeExercises,
  checkName,
  clientOf,
  ENDURANCE,
  orderWith,
  placeOfEndurance,
  requireClientTraining,
  requireExercise,
  requireTraining,
  UNSAVED,
  vExerciseOrder,
  type ExerciseOrder,
} from './model/trainings'
import { requireCoach, requireUser } from './model/users'
import { changeTraining, touchPlanOf } from './model/planEdits'
import { deleteAdded, moveTrainings, planned, plannedExercises, plannedTraining, plannedTrainings, planOrder, planTraining, touch, unsavedChanges } from './model/unsaved'
import { unseenSummary } from './model/summaries'

/**
 * Everything on a client's page; null unless the signed-in user is that client or their coach. The id
 * comes from the page's address, so it may be anything.
 */
export const ofClient = query({
  args: {
    clientId: v.string(),
    /** Not used any more: pages opened before #203 still send it. */
    weekStart: v.optional(v.string()),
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
      /**
       * What the coach has changed and not saved, and when they last did; null without any. The coach gets
       * the plan as it will be, the client as it is. Only the coach is told.
       */
      unsaved: v.union(v.null(), v.object({ at: v.number(), changes: v.array(vPlanChange) })),
      /** Whether the client finished their plan before its changes were saved, which the coach hasn't read yet. */
      hasLostChanges: v.boolean(),
      /** The pace to go by at each level, in seconds for a kilometre; missing without any endurance to do. */
      paces: v.optional(vPaces),
      /** What the client's latest tests say about each level. */
      tests: vLevelTests,
      /** The sets of the step shown: a cycle of a simple plan, a week of a periodized one. */
      week: v.object({ sets: v.number(), bodyParts: v.array(v.object({ part: vBodyPart, sets: v.number() })) }),
      /**
       * A step the client finished and hasn't looked back on yet: where it was in its cycle, and
       * how many sets they did in it for each body part. Only the client is told.
       */
      summary: v.union(
        v.null(),
        v.object({
          id: v.id('finishedSteps'),
          kind: v.union(v.literal('simple'), v.literal('periodized')),
          number: v.number(),
          all: v.number(),
          bodyParts: v.array(v.object({ part: vBodyPart, sets: v.number() })),
        }),
      ),
    }),
  ),
  handler: async (ctx, args) => {
    const access = await clientOf(ctx, args.clientId)
    if (!access) return null
    const { client, viewer } = access

    const followed = await activeProgram(ctx, client._id)
    const isPlanned = viewer === 'coach' && followed?.unsaved !== undefined
    const program = isPlanned ? planned(followed) : followed
    const cycle = program?.cycle ?? DEFAULT_CYCLE
    const finished = program ? await finishedSteps(ctx, program._id) : []
    const steps = stepsOf(cycle)
    const current = currentStep(cycle, finished)
    const shown = steps.find((step) => step === args.step) ?? current ?? steps.at(-1)!
    const completions = program ? await completionsIn(ctx, program._id, shown) : []
    const all = isPlanned ? await plannedTrainings(ctx, followed._id) : await trainingsIn(ctx, client._id, program)
    const counts = countTrainings(cycle, isPlanned ? all.filter(({ unsaved }) => !unsaved?.isRemoved) : all)
    const trainings = all.filter(({ microcycle }) => microcycle === microcycleAt(cycle, shown))
    const coaching = await activeCoaching(ctx, client._id)
    const coachId = coaching?.coachId
    const prepared = async (state: 'draft' | 'next') => {
      const plan = viewer === 'coach' ? await programFor(ctx, client._id, state) : null
      // One left by an earlier coach isn't this one's to open.
      return plan && plan.coachId === coachId ? plan._id : null
    }
    const tests = await levelTestsOf(ctx, client._id)
    const span = await stepSpan(ctx, client._id, program, shown, current)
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
      week: await setsIn(ctx, client._id, span),
      summary: viewer === 'client' ? await unseenSummary(ctx, client._id) : null,
      paces: trainings.some(({ parts }) => parts) ? pacesWith(tests, await pacesOf(ctx, client._id)) : undefined,
      tests,
      draft: await prepared('draft'),
      next: await prepared('next'),
      unsaved:
        isPlanned && coachId
          ? { at: followed.unsaved!.at, changes: await unsavedChanges(ctx, followed, coachId) }
          : null,
      hasLostChanges: viewer === 'coach' && coaching?.lostChangesAt !== undefined,
      trainings: await showTrainings(ctx, trainings, {
        clientId: client._id,
        coachId,
        completions,
        step: shown,
        isPlanned,
        span,
        newRecordings:
          viewer === 'coach' ? new Set((await newRecordings(ctx, client._id)).map(({ lineId }) => lineId)) : undefined,
      }),
    }
  },
})

/** How many sets the client did in a step, and how many for each body part. */
async function setsIn(ctx: QueryCtx, clientId: Id<'users'>, span: StepSpan | null) {
  const results = await stepResults(ctx, clientId, span)
  return {
    sets: results.reduce((sum, result) => sum + result.sets.length, 0),
    bodyParts: countSets(await workIn(ctx, results)),
  }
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

/**
 * The client leaves out an exercise of a training, or what is left of it, or the endurance among them,
 * in the step they are at. They can still do it: that takes the skip away.
 */
export const skipItem = mutation({
  args: { id: v.id('trainings'), step: v.string(), item: v.union(v.id('exercises'), v.literal(ENDURANCE)) },
  returns: v.null(),
  handler: async (ctx, { id, step, item }) => {
    const training = await requireClientTraining(ctx, id, 'complete')
    const { clientId, microcycle, parts } = training
    if (item === ENDURANCE ? !parts : (await requireExercise(ctx, item, 'complete')).trainingId !== id) {
      throw new ConvexError({ code: 'EXERCISE_NOT_FOUND' })
    }
    const { _id, cycle } = await ensureProgram(ctx, clientId)
    if (microcycle !== microcycleAt(cycle, step) || step !== currentStep(cycle, await finishedSteps(ctx, _id))) {
      throw new ConvexError({ code: 'NOT_THIS_STEP' })
    }
    await leaveOut(ctx, { clientId, trainingId: id, step, item })
    return null
  },
})

/** Adds a training to a client's plan, or to one being prepared. In a periodized plan, to one of its steps. */
export const create = mutation({
  args: { plan: vPlanOf, name: v.string(), step: v.optional(v.string()) },
  returns: v.id('trainings'),
  handler: async (ctx, { plan, name, step = '' }) => {
    const program = await requirePlan(ctx, plan)
    const id = await insertTraining(ctx, program, step, { name: checkName(name) })
    if (program.state === 'active') await touch(ctx, program._id, (await requireCoach(ctx))._id)
    return id
  },
})

/** The order, with the endurance where it is when an app from before it could be moved says nothing about it. */
function withEndurance(order: ExerciseOrder, now: ExerciseOrder): ExerciseOrder {
  const at = now.indexOf(ENDURANCE)
  return at === -1 || order.includes(ENDURANCE) ? order : order.toSpliced(at, 0, ENDURANCE)
}

/**
 * Puts a training's exercises in a new order. The client may do it too: the order is the training's,
 * so the coach sees it as well. The coach's own order waits, as any change of theirs, and then it wins.
 * `order` has every exercise still in the training, once, for the coach also those that wait to be removed,
 * and `ENDURANCE` where there is any.
 */
export const reorder = mutation({
  args: { id: v.id('trainings'), order: vExerciseOrder },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { id } = args
    const training = await requireTraining(ctx, id, 'reorder')
    const isWaiting = training.clientId !== undefined && (await requireUser(ctx)).role === 'coach'
    const { parts, exerciseOrder } = isWaiting ? plannedTraining(training) : training
    const exercises = await (isWaiting ? plannedExercises : activeExercises)(ctx, id)
    const now = orderWith(exercises.map(({ _id }) => _id), parts && placeOfEndurance(exercises, exerciseOrder))
    const order = parts ? withEndurance(args.order, now) : args.order
    const ids = new Set([...now, ...(parts && order.includes(ENDURANCE) ? [ENDURANCE] : [])])
    const isEveryOnce = order.length === ids.size && order.every((each) => ids.has(each)) && new Set(order).size === ids.size
    if (!isEveryOnce) throw new ConvexError({ code: 'OTHER_EXERCISES' })
    if (!isWaiting || training.endedAt === UNSAVED) {
      // At the end it stays there, also when exercises are added.
      await ctx.db.patch('trainings', id, { exerciseOrder: order.at(-1) === ENDURANCE ? order.slice(0, -1) : order })
      return null
    }
    await planOrder(ctx, training, order)
    await touchPlanOf(ctx, training)
    return null
  },
})

/**
 * Puts the trainings of a plan in a new order; in a periodized one, those of the step. On a plan a client
 * follows it waits until that is saved. `order` has every training of the step once, also those that wait to be removed.
 */
export const move = mutation({
  args: { plan: vPlanOf, step: v.string(), order: v.array(v.id('trainings')) },
  returns: v.null(),
  handler: async (ctx, { plan, step, order }) => {
    const { _id, cycle, state } = await requirePlan(ctx, plan)
    // As it is stored, without what waits put in its place.
    const program = (await ctx.db.get('programs', _id))!
    if (cycle.kind === 'periodized') await checkOpenStep(ctx, { ...program, cycle }, step)
    const inStep = (await plannedTrainings(ctx, _id)).filter(({ microcycle }) => microcycle === microcycleAt(cycle, step))
    const ids = new Set(inStep.map((training) => training._id))
    const isEveryOnce = order.length === ids.size && order.every((each) => ids.has(each)) && new Set(order).size === ids.size
    if (!isEveryOnce) throw new ConvexError({ code: 'OTHER_TRAININGS' })
    await moveTrainings(ctx, program, order)
    if (state === 'active') await touch(ctx, _id, (await requireCoach(ctx))._id)
    return null
  },
})

/** Fills an empty microcycle with the trainings of the one before it, to change from there. */
export const copyPrevious = mutation({
  args: { plan: vPlanOf, step: v.string() },
  returns: v.null(),
  handler: async (ctx, { plan, step }) => {
    const program = await requirePlan(ctx, plan)
    const { _id: coachId } = await requireCoach(ctx)
    await copyPreviousStep(ctx, program, step, coachId)
    if (program.state === 'active') await touch(ctx, program._id, coachId)
    return null
  },
})

export const rename = mutation({
  args: { id: v.id('trainings'), name: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, name }) => {
    const training = await requireTraining(ctx, id, 'changePlan')
    await changeTraining(ctx, training, { name: checkName(name) })
    return null
  },
})

/** Takes a training out of a plan. From one that a client follows it goes once that is saved, and its exercises and results stay in the database. */
export const remove = mutation({
  args: { id: v.id('trainings') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const training = await requireTraining(ctx, id, 'changePlan')
    if (training.clientId === undefined) await ctx.db.patch('trainings', id, { endedAt: Date.now() })
    else {
      if (training.endedAt === UNSAVED) await deleteAdded(ctx, id)
      else await planTraining(ctx, id, { isRemoved: true })
      await touchPlanOf(ctx, training)
    }
    return null
  },
})
