import { ConvexError, v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { mutation, query, type QueryCtx } from './_generated/server'
import { vBodyPart } from './model/bodyParts'
import { countSets, type Work } from './model/bodySets'
import { arrangedClients } from './model/coachings'
import { MAX_COMMENTS_SHOWN, newComments } from './model/comments'
import { DEFAULT_CYCLE, mesocycleOf, stepsOf } from './model/cycles'
import { addDays, checkDate } from './model/dates'
import { doneInStep, showDone, vShownDone } from './model/enduranceResults'
import { notify } from './model/notifications'
import { bodyPartsOf, ownFinder, whatIs } from './model/ownExercises'
import { showChange, untoldChanges, vPlanChange } from './model/planChanges'
import { activeProgram, unreviewedSteps } from './model/programs'
import { MAX_REMARKS } from './model/reviews'
import { currentStep, finishedSteps, isInSpan, startOf, stepSpan } from './model/steps'
import { checkText, clientOfCoach, requireTrainingClient, vMeasure, vSet } from './model/trainings'
import { authorOf, currentUser, requireCoach, vAuthorGone } from './model/users'

/** The newest reviews a client sees. */
const MAX_REVIEWS_SHOWN = 10
// Years of training several times a week.
const MAX_RESULTS = 5000
const MAX_COMPLETIONS = 2000
// More than anyone runs in a cycle and the ones after it that wait for their review.
const MAX_STEP_ENDURANCE = 500
// Each week of a periodized plan has its own. A query may look up 4096 documents one by one.
const MAX_EXERCISES = 3000

/** Every step of the signed-in coach's current clients waiting for a review, oldest first. */
export const queue = query({
  args: {},
  returns: v.array(v.object({ id: v.id('finishedSteps'), clientId: v.id('users') })),
  handler: async (ctx) => {
    const user = await currentUser(ctx)
    if (user?.role !== 'coach') return []
    const clients = await arrangedClients(ctx, user._id)
    const steps = await Promise.all(clients.map(({ clientId }) => unreviewedSteps(ctx, clientId)))
    return steps
      .flat()
      .sort((a, b) => a._creationTime - b._creationTime)
      .map(({ _id, clientId }) => ({ id: _id, clientId }))
  },
})

/** Where a finished step was in its cycle, from 1, and in which mesocycle, if there are any. */
const vPlace = v.object({ number: v.number(), all: v.number(), mesocycle: v.union(v.string(), v.null()) })

async function placeOf(ctx: QueryCtx, { programId, step }: Doc<'finishedSteps'>) {
  const program = await ctx.db.get('programs', programId)
  const steps = program ? stepsOf(program.cycle) : []
  return {
    number: steps.indexOf(step) + 1,
    all: steps.length,
    mesocycle: (program && mesocycleOf(program.cycle, step)?.name) ?? null,
  }
}

/**
 * The first day of the mesocycle of the step under review, or of the one the client is at without
 * any; null for the first mesocycle and in a simple cycle.
 */
async function mesocycleStart(ctx: QueryCtx, program: Doc<'programs'>, reviewed?: Doc<'finishedSteps'>) {
  const { _id, cycle } = program
  const finished = await finishedSteps(ctx, _id)
  const steps = stepsOf(cycle)
  const step = reviewed?.step ?? currentStep(cycle, finished) ?? steps.at(-1)!
  const first = mesocycleOf(cycle, step)?.microcycles[0]?.key
  const before = first && steps[steps.indexOf(first) - 1]
  const last = finished.find((each) => each.step === before)
  return last ? addDays(last.finishedOn, 1) : null
}

/** What was decided about the trainings of a finished step. */
const completionsOf = (ctx: QueryCtx, { programId, step }: Doc<'finishedSteps'>) =>
  ctx.db
    .query('completions')
    .withIndex('by_programId_and_step', (q) => q.eq('programId', programId).eq('step', step))
    .take(50)

/** The endurance done in the completed trainings of a finished step. */
async function enduranceOf(ctx: QueryCtx, finished: Doc<'finishedSteps'>) {
  const { programId, step } = finished
  const isFollowed = (await ctx.db.get('programs', programId))?.state === 'active'
  const lines = await Promise.all(
    (await completionsOf(ctx, finished)).map(async ({ trainingId, isSkipped }) => {
      const done = isSkipped ? null : await doneInStep(ctx, trainingId, step)
      const training = done && (await ctx.db.get('trainings', trainingId))
      if (!training) return null
      const isInPlan = isFollowed && training.endedAt === undefined
      return { trainingId, step, name: training.name, isInPlan, done: showDone(done) }
    }),
  )
  return lines.filter((line) => line !== null)
}

/** What a coach reviews: the steps waiting, oldest first, and what they changed since the last review. */
export const pending = query({
  args: { clientId: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      id: v.id('users'),
      name: v.union(v.string(), v.null()),
      /** What the steps of the plan are: cycles or weeks. */
      kind: v.union(v.literal('simple'), v.literal('periodized')),
      steps: v.array(
        v.object({
          id: v.id('finishedSteps'),
          place: vPlace,
          finishedOn: v.string(),
          trainings: v.array(v.object({ name: v.string(), date: v.string(), isSkipped: v.boolean() })),
        }),
      ),
      /** The endurance done in the oldest step, a whole training or the section of one, in the order it was completed. */
      endurance: v.array(
        v.object({
          trainingId: v.id('trainings'),
          step: v.string(),
          name: v.string(),
          /** Whether it is still in the plan the client follows, where its screen is. */
          isInPlan: v.boolean(),
          done: vShownDone,
        }),
      ),
      changes: v.array(vPlanChange),
      /** The first days of the cycle (the mesocycle, if there are any) and of the whole program; empty from the very beginning. */
      cycleFrom: v.string(),
      programFrom: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const client = (await clientOfCoach(ctx, args.clientId))?.client
    if (!client) return null
    const steps = await unreviewedSteps(ctx, client._id)
    // After the last step the next plan may have started, but the one to look at is the one reviewed.
    const program = steps[0]
      ? await ctx.db.get('programs', steps[0].programId)
      : await activeProgram(ctx, client._id)
    const startedOn = program?.startedOn ?? ''
    return {
      id: client._id,
      name: client.name ?? null,
      kind: (program?.cycle ?? DEFAULT_CYCLE).kind,
      steps: await Promise.all(
        steps.map(async (finished) => {
          const completions = await completionsOf(ctx, finished)
          return {
            id: finished._id,
            place: await placeOf(ctx, finished),
            finishedOn: finished.finishedOn,
            trainings: await Promise.all(
              completions.map(async ({ trainingId, date, isSkipped }) => ({
                name: (await ctx.db.get('trainings', trainingId))?.name ?? '',
                date,
                isSkipped: isSkipped ?? false,
              })),
            ),
          }
        }),
      ),
      endurance: steps[0] ? await enduranceOf(ctx, steps[0]) : [],
      changes: (await untoldChanges(ctx, client._id)).map(showChange),
      cycleFrom: (program && (await mesocycleStart(ctx, program, steps[0]))) ?? startedOn,
      programFrom: program?.seriesStartedOn ?? startedOn,
    }
  },
})

/** The step under review, or the one the client is at, the last one after it: its plan and its span. */
async function reviewedStep(ctx: QueryCtx, clientId: Id<'users'>, reviewed: Doc<'finishedSteps'> | null) {
  const program = reviewed ? await ctx.db.get('programs', reviewed.programId) : await activeProgram(ctx, clientId)
  const cycle = program?.cycle ?? DEFAULT_CYCLE
  const current = currentStep(cycle, program ? await finishedSteps(ctx, program._id) : [])
  const step = reviewed?.step ?? current ?? stepsOf(cycle).at(-1)!
  return { programId: program?._id, step, span: (await stepSpan(ctx, clientId, program, step, current))! }
}

/**
 * What a client has done since a day, or ever when `from` is empty, or only in one step: for each exercise by its name,
 * whichever plan it was in. Null for anyone but their coach.
 */
export const progress = query({
  args: {
    clientId: v.string(),
    from: v.string(),
    /** Only this finished step, or the one the client is at when null, whatever `from` says. */
    step: v.optional(v.union(v.null(), v.id('finishedSteps'))),
  },
  returns: v.union(
    v.null(),
    v.object({
      completed: v.number(),
      skipped: v.number(),
      sets: v.number(),
      /** Whether there is any endurance, which isn't among the exercises. */
      hasEndurance: v.boolean(),
      bodyParts: v.array(v.object({ part: vBodyPart, sets: v.number() })),
      exercises: v.array(
        v.object({
          id: v.id('exercises'),
          name: v.string(),
          measure: vMeasure,
          missing: v.optional(v.union(v.literal('deleted'), v.literal('private'))),
          /** Oldest first. */
          results: v.array(v.object({ id: v.id('results'), date: v.string(), sets: v.array(vSet) })),
        }),
      ),
    }),
  ),
  handler: async (ctx, args) => {
    const client = (await clientOfCoach(ctx, args.clientId))?.client
    if (!client) return null
    const { _id: coachId } = await requireCoach(ctx)
    const finished = args.step ? await ctx.db.get('finishedSteps', args.step) : null
    if (args.step && finished?.clientId !== client._id) return null
    const only = args.step === undefined ? null : await reviewedStep(ctx, client._id, finished)
    const from = only ? startOf(only.span) : args.from && checkDate(args.from)
    const isShown = (done: Pick<Doc<'results'>, 'date' | '_creationTime'>) => !only || isInSpan(done, only.span)
    const decided = await ctx.db
      .query('completions')
      .withIndex('by_clientId_and_date', (q) => q.eq('clientId', client._id).gte('date', from))
      .order('desc')
      .take(MAX_COMPLETIONS)
    const completions = decided.filter(({ programId, step }) => !only || (programId === only.programId && step === only.step))
    const all = await ctx.db
      .query('results')
      .withIndex('by_clientId_and_date', (q) => q.eq('clientId', client._id).gte('date', from))
      .order('desc')
      .take(MAX_RESULTS)
    const newest = all.filter(isShown)

    const endurance = await ctx.db
      .query('enduranceResults')
      .withIndex('by_clientId_and_date', (q) => q.eq('clientId', client._id).gte('date', from))
      .order('desc')
      .take(only ? MAX_STEP_ENDURANCE : 1)

    const results = new Map<Id<'exercises'>, Doc<'results'>[]>()
    for (const result of newest.reverse()) {
      const same = results.get(result.exerciseId)
      if (same) same.push(result)
      else results.set(result.exerciseId, [result])
    }
    const work: Pick<Work, 'parts' | 'sets'>[] = []
    const exercises = new Map<string, { id: Id<'exercises'>; name: string; measure: 'reps' | 'seconds'; missing?: 'deleted' | 'private'; results: Doc<'results'>[] }>()
    const findOwn = ownFinder(ctx)
    for (const [id, done] of [...results].slice(-MAX_EXERCISES)) {
      const exercise = await ctx.db.get('exercises', id)
      if (!exercise) continue
      const sets = done.reduce((sum, result) => sum + result.sets.length, 0)
      work.push({ parts: await bodyPartsOf(ctx, exercise, findOwn), sets })
      const { name, missing } = await whatIs(ctx, exercise, coachId, findOwn)
      const { measure } = exercise
      const key = missing ? id : `${measure} ${name.toLowerCase()}`
      const same = exercises.get(key)
      if (same) same.results.push(...done)
      else exercises.set(key, { id, name, measure, missing, results: [...done] })
    }

    const skipped = completions.filter(({ isSkipped }) => isSkipped).length
    return {
      completed: completions.length - skipped,
      skipped,
      sets: newest.reduce((sum, result) => sum + result.sets.length, 0),
      hasEndurance: endurance.some(isShown),
      bodyParts: countSets(work),
      exercises: [...exercises.values()].map(({ results, ...exercise }) => ({
        ...exercise,
        results: results
          .sort((a, b) => a.date.localeCompare(b.date))
          .map(({ _id, date, sets }) => ({ id: _id, date, sets })),
      })),
    }
  },
})

/**
 * The coach is done reviewing: a step, or how things are going so far without one. The client gets
 * the remarks along with what was changed, and nothing they wrote about the trainings is new any more.
 */
export const finish = mutation({
  args: { clientId: v.id('users'), stepId: v.optional(v.id('finishedSteps')), text: v.string() },
  returns: v.null(),
  handler: async (ctx, { clientId, stepId, text }) => {
    await requireTrainingClient(ctx, clientId, 'changePlan')
    const { _id: coachId } = await requireCoach(ctx)
    const step = stepId && (await ctx.db.get('finishedSteps', stepId))
    if (stepId && step?.clientId !== clientId) throw new ConvexError({ code: 'STEP_NOT_FOUND' })
    // Pressed twice, or in two windows.
    if (step?.reviewId) return null
    const reviewId = await ctx.db.insert('reviews', { clientId, coachId, text: checkText(text, MAX_REMARKS) })
    if (step) await ctx.db.patch('finishedSteps', step._id, { reviewId })
    for (const { _id } of await untoldChanges(ctx, clientId)) await ctx.db.patch('planChanges', _id, { reviewId })
    for (const { _id } of await newComments(ctx, clientId).take(MAX_COMMENTS_SHOWN)) await ctx.db.patch('comments', _id, { newFrom: undefined })
    await notify(ctx, clientId, 'review', '/')
    return null
  },
})

/** The signed-in client's newest reviews, newest first; empty for anyone else. */
export const mine = query({
  args: {},
  returns: v.array(
    v.object({
      id: v.id('reviews'),
      coachName: v.union(v.string(), v.null()),
      ...vAuthorGone,
      at: v.number(),
      text: v.string(),
      /** Which step it is about; null when it was about how things were going. */
      place: v.union(vPlace, v.null()),
      changes: v.array(vPlanChange),
    }),
  ),
  handler: async (ctx) => {
    const user = await currentUser(ctx)
    if (user?.role !== 'client') return []
    const reviews = await ctx.db
      .query('reviews')
      .withIndex('by_clientId', (q) => q.eq('clientId', user._id))
      .order('desc')
      .take(MAX_REVIEWS_SHOWN)
    return await Promise.all(
      reviews.map(async ({ _id, _creationTime, coachId, text }) => {
        const step = await ctx.db
          .query('finishedSteps')
          .withIndex('by_clientId_and_reviewId', (q) => q.eq('clientId', user._id).eq('reviewId', _id))
          .first()
        const changes = await ctx.db
          .query('planChanges')
          .withIndex('by_clientId_and_reviewId', (q) => q.eq('clientId', user._id).eq('reviewId', _id))
          .take(50)
        const { name: coachName, isAuthorGone } = await authorOf(ctx, coachId)
        return {
          id: _id,
          coachName,
          isAuthorGone,
          at: _creationTime,
          text,
          place: step && (await placeOf(ctx, step)),
          changes: changes.map(showChange),
        }
      }),
    )
  },
})
