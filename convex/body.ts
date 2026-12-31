import { v } from 'convex/values'
import { query } from './_generated/server'
import { vBodyPart } from './model/bodyParts'
import { countSets, cycleWork, exercisesByPart, hasCycle, trainingFinder, workIn } from './model/bodySets'
import { activeCoaching } from './model/coachings'
import { DEFAULT_CYCLE, stepsOf } from './model/cycles'
import { ownFinder } from './model/ownExercises'
import { activeProgram } from './model/programs'
import { currentStep, finishedSteps, stepResults, stepSpan } from './model/steps'
import { clientOf } from './model/trainings'

/**
 * The times a client's sets are counted over: the step they are at (a cycle of a simple plan, a week of a
 * periodized one), the one before it, or the plan they follow now.
 */
const vTime = v.union(v.literal('week'), v.literal('lastWeek'), v.literal('cycle'))

/**
 * How many sets a client did for each body part, and of which exercises. Null for anyone but the
 * client and their current coach.
 */
export const sets = query({
  args: {
    clientId: v.string(),
    /** Not used any more: pages opened before #203 still send it. */
    weekStart: v.optional(v.string()),
    time: vTime,
  },
  returns: v.union(
    v.null(),
    v.object({
      name: v.union(v.string(), v.null()),
      /** What the steps of the plan are: cycles or weeks. */
      kind: v.union(v.literal('simple'), v.literal('periodized')),
      /** Whether there is a step before the one the client is at. */
      hasLast: v.boolean(),
      /** Whether there is a plan, and so a whole one to ask about. */
      hasCycle: v.boolean(),
      /** The time these are of: the one asked for, or this step when there is no such time. */
      time: vTime,
      /** Every part there is; null when there is too much to count. */
      bodyParts: v.union(
        v.null(),
        v.array(
          v.object({
            part: vBodyPart,
            sets: v.number(),
            /** In the step before the one shown; null for the first one and for the whole plan. */
            before: v.union(v.number(), v.null()),
            /** The most sets first; they add up to `sets`. */
            exercises: v.array(
              v.object({
                /** Empty when it is `missing`: deleted by its coach, or of another coach. */
                name: v.string(),
                missing: v.optional(v.union(v.literal('deleted'), v.literal('private'))),
                training: v.string(),
                sets: v.number(),
              }),
            ),
          }),
        ),
      ),
    }),
  ),
  handler: async (ctx, args) => {
    const client = (await clientOf(ctx, args.clientId))?.client
    if (!client) return null
    const isInPlan = await hasCycle(ctx, client._id)
    const program = await activeProgram(ctx, client._id)
    const cycle = program?.cycle ?? DEFAULT_CYCLE
    const steps = stepsOf(cycle)
    const current = currentStep(cycle, program ? await finishedSteps(ctx, program._id) : [])
    // After the last step, that one.
    const at = current ? steps.indexOf(current) : steps.length - 1
    const isThere = { week: true, lastWeek: at > 0, cycle: isInPlan }[args.time]
    const time = isThere ? args.time : 'week'
    const about = { name: client.name ?? null, kind: cycle.kind, hasLast: at > 0, hasCycle: isInPlan, time }

    const findOwn = ownFinder(ctx)
    const trainings = trainingFinder(ctx)
    const stepWork = async (place: number) => {
      const span = await stepSpan(ctx, client._id, program, steps[place]!, current)
      return await workIn(ctx, await stepResults(ctx, client._id, span), findOwn)
    }
    const shown = time === 'lastWeek' ? at - 1 : at
    const work = time === 'cycle' ? await cycleWork(ctx, client._id, findOwn, trainings) : await stepWork(shown)
    if (work === null) return { ...about, bodyParts: null }

    const before = time === 'cycle' || shown === 0 ? null : countSets(await stepWork(shown - 1))
    const coachId = (await activeCoaching(ctx, client._id))?.coachId
    const exercises = await exercisesByPart(ctx, work, coachId, findOwn, trainings)
    return {
      ...about,
      bodyParts: countSets(work).map(({ part, sets }) => ({
        part,
        sets,
        before: before?.find((each) => each.part === part)?.sets ?? null,
        exercises: exercises.get(part)!,
      })),
    }
  },
})
