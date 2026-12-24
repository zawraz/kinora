import { ConvexError, v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { mutation, query, type QueryCtx } from './_generated/server'
import { BODY_PARTS, vBodyPart, type BodyPart } from './model/bodyParts'
import { arrangedClients } from './model/coachings'
import { newComments } from './model/comments'
import { mesocycleOf, stepsOf } from './model/cycles'
import { addDays, checkDate } from './model/dates'
import { bodyPartsOf, ownFinder, whatIs } from './model/ownExercises'
import { showChange, untoldChanges, vPlanChange } from './model/planChanges'
import { activeProgram, unreviewedSteps } from './model/programs'
import { MAX_REMARKS } from './model/reviews'
import { currentStep, finishedSteps } from './model/steps'
import { checkText, requireTrainingClient, trainingClient, vMeasure, vSet } from './model/trainings'
import { currentUser, requireCoach } from './model/users'

/** The newest reviews a client sees. */
const MAX_REVIEWS_SHOWN = 10
// Years of training several times a week.
const MAX_RESULTS = 5000
const MAX_COMPLETIONS = 2000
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

/** The client, when the signed-in user is their coach. The id comes from the page's address. */
async function clientOfCoach(ctx: QueryCtx, id: string): Promise<Doc<'users'> | null> {
  const clientId = ctx.db.normalizeId('users', id)
  const access = clientId && (await trainingClient(ctx, clientId))
  return access && access.viewer === 'coach' ? access.client : null
}

/** What a coach reviews: the steps waiting, oldest first, and what they changed since the last review. */
export const pending = query({
  args: { clientId: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      id: v.id('users'),
      name: v.union(v.string(), v.null()),
      steps: v.array(
        v.object({
          id: v.id('finishedSteps'),
          place: vPlace,
          finishedOn: v.string(),
          trainings: v.array(v.object({ name: v.string(), date: v.string(), isSkipped: v.boolean() })),
        }),
      ),
      changes: v.array(vPlanChange),
      /** The first days of the cycle (the mesocycle, if there are any) and of the whole program; empty from the very beginning. */
      cycleFrom: v.string(),
      programFrom: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const client = await clientOfCoach(ctx, args.clientId)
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
      steps: await Promise.all(
        steps.map(async (finished) => {
          const completions = await ctx.db
            .query('completions')
            .withIndex('by_programId_and_step', (q) => q.eq('programId', finished.programId).eq('step', finished.step))
            .take(50)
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
      changes: (await untoldChanges(ctx, client._id)).map(showChange),
      cycleFrom: (program && (await mesocycleStart(ctx, program, steps[0]))) ?? startedOn,
      programFrom: program?.seriesStartedOn ?? startedOn,
    }
  },
})

/**
 * What a client has done since a day, or ever when `from` is empty: for each exercise by its name,
 * whichever plan it was in. Null for anyone but their coach.
 */
export const progress = query({
  args: { clientId: v.string(), from: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      completed: v.number(),
      skipped: v.number(),
      sets: v.number(),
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
    const client = await clientOfCoach(ctx, args.clientId)
    if (!client) return null
    const { _id: coachId } = await requireCoach(ctx)
    const from = args.from && checkDate(args.from)
    const completions = await ctx.db
      .query('completions')
      .withIndex('by_clientId_and_date', (q) => q.eq('clientId', client._id).gte('date', from))
      .order('desc')
      .take(MAX_COMPLETIONS)
    const newest = await ctx.db
      .query('results')
      .withIndex('by_clientId_and_date', (q) => q.eq('clientId', client._id).gte('date', from))
      .order('desc')
      .take(MAX_RESULTS)

    const results = new Map<Id<'exercises'>, Doc<'results'>[]>()
    for (const result of newest.reverse()) {
      const same = results.get(result.exerciseId)
      if (same) same.push(result)
      else results.set(result.exerciseId, [result])
    }
    const setsOf = new Map<BodyPart, number>()
    const exercises = new Map<string, { id: Id<'exercises'>; name: string; measure: 'reps' | 'seconds'; missing?: 'deleted' | 'private'; results: Doc<'results'>[] }>()
    const findOwn = ownFinder(ctx)
    for (const [id, done] of [...results].slice(-MAX_EXERCISES)) {
      const exercise = await ctx.db.get('exercises', id)
      if (!exercise) continue
      const sets = done.reduce((sum, result) => sum + result.sets.length, 0)
      for (const part of await bodyPartsOf(ctx, exercise, findOwn)) setsOf.set(part, (setsOf.get(part) ?? 0) + sets)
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
      bodyParts: BODY_PARTS.map((part) => ({ part, sets: setsOf.get(part) ?? 0 })),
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
    for (const { _id } of await newComments(ctx, clientId)) await ctx.db.patch('comments', _id, { newFrom: undefined })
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
        return {
          id: _id,
          coachName: (await ctx.db.get('users', coachId))?.name ?? null,
          at: _creationTime,
          text,
          place: step && (await placeOf(ctx, step)),
          changes: changes.map(showChange),
        }
      }),
    )
  },
})
