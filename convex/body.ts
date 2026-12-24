import { v } from 'convex/values'
import { query } from './_generated/server'
import { vBodyPart } from './model/bodyParts'
import { countSets, cycleWork, exercisesByPart, hasCycle, trainingFinder, weekResults, workIn } from './model/bodySets'
import { activeCoaching } from './model/coachings'
import { addDays } from './model/dates'
import { ownFinder } from './model/ownExercises'
import { clientOf } from './model/trainings'

/** The times a client's sets are counted over: this week, the one before it, or the plan they follow now. */
const vTime = v.union(v.literal('week'), v.literal('lastWeek'), v.literal('cycle'))

/**
 * How many sets a client did for each body part, and of which exercises. Null for anyone but the
 * client and their current coach. `weekStart` is the first day of this week.
 */
export const sets = query({
  args: { clientId: v.string(), weekStart: v.string(), time: vTime },
  returns: v.union(
    v.null(),
    v.object({
      name: v.union(v.string(), v.null()),
      /** Whether there is a plan, and so a cycle to ask about. */
      hasCycle: v.boolean(),
      /** The time these are of: the one asked for, or this week when there is no cycle. */
      time: vTime,
      /** Every part there is; null when there is too much to count. */
      bodyParts: v.union(
        v.null(),
        v.array(
          v.object({
            part: vBodyPart,
            sets: v.number(),
            /** In the week before the one shown; null for the whole cycle. */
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
    const time = args.time === 'cycle' && !isInPlan ? 'week' : args.time
    const about = { name: client.name ?? null, hasCycle: isInPlan, time }

    const findOwn = ownFinder(ctx)
    const trainings = trainingFinder(ctx)
    const weekWork = async (start: string) => await workIn(ctx, await weekResults(ctx, client._id, start), findOwn)
    const start = time === 'lastWeek' ? addDays(args.weekStart, -7) : args.weekStart
    const work = time === 'cycle' ? await cycleWork(ctx, client._id, findOwn, trainings) : await weekWork(start)
    if (work === null) return { ...about, bodyParts: null }

    const before = time === 'cycle' ? null : countSets(await weekWork(addDays(start, -7)))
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
