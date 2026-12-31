import { v } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { latestPaces, vDone, vPart, type Paces } from './endurance'

/** The newest results that are asked for the client's pace at each level. */
const MAX_RESULTS_FOR_PACES = 30
/** Enough to get past trainings the coach added and took out again. */
const MAX_TRAININGS_LOOKED_AT = 20

export const vShownDone = vDone.extend({ id: v.id('enduranceResults'), date: v.string() })

/** The endurance in a training, whether it is all of it or a section at its end. */
export const vShownEndurance = v.object({
  parts: v.array(vPart),
  /** What the client did in the step shown; null while there is nothing. */
  done: v.union(vShownDone, v.null()),
  /** What they did the time before that, in an earlier plan too. */
  last: v.union(vShownDone, v.null()),
  /** Whether the client left it out in the step shown, among the exercises of a strength training. */
  isSkipped: v.boolean(),
})

export const showDone = ({ _id, date, planned, meters, seconds, pulse, parts }: Doc<'enduranceResults'>) => ({
  id: _id,
  date,
  planned,
  meters,
  seconds,
  pulse,
  parts,
})

/** The training a training's results are kept together by, through the copies for the same client. */
export const lineOfTraining = ({ _id, lineId }: Pick<Doc<'trainings'>, '_id' | 'lineId'>) => lineId ?? _id

/** What was done of a training in one step; null when nothing was. */
export async function doneInStep(ctx: QueryCtx, trainingId: Id<'trainings'>, step: string) {
  return await ctx.db
    .query('enduranceResults')
    .withIndex('by_trainingId_and_step_and_date', (q) => q.eq('trainingId', trainingId).eq('step', step))
    .order('desc')
    .first()
}

/** What the client did of a training the time before `done`, or last without it. Several can be of one day. */
async function lastOf(ctx: QueryCtx, clientId: Id<'users'>, training: Doc<'trainings'>, done: Doc<'enduranceResults'> | null) {
  const lineId = lineOfTraining(training)
  const sameDay =
    done &&
    (await ctx.db
      .query('enduranceResults')
      .withIndex('by_clientId_and_lineId_and_date', (q) =>
        q.eq('clientId', clientId).eq('lineId', lineId).eq('date', done.date).lt('_creationTime', done._creationTime),
      )
      .order('desc')
      .first())
  if (sameDay) return sameDay
  return await ctx.db
    .query('enduranceResults')
    .withIndex('by_clientId_and_lineId_and_date', (q) => {
      const line = q.eq('clientId', clientId).eq('lineId', lineId)
      return done ? line.lt('date', done.date) : line
    })
    .order('desc')
    .first()
}

/** A training's endurance as a screen shows it; undefined when it has none. */
export async function showEndurance(
  ctx: QueryCtx,
  training: Doc<'trainings'>,
  { clientId, step, isSkipped }: { clientId?: Id<'users'>; step?: string; isSkipped: boolean },
) {
  if (!training.parts) return undefined
  const done = step === undefined ? null : await doneInStep(ctx, training._id, step)
  const last = clientId ? await lastOf(ctx, clientId, training, done) : null
  return { parts: training.parts, done: done && showDone(done), last: last ? showDone(last) : null, isSkipped }
}

/** The client's latest pace at each level, in any training. */
export async function pacesOf(ctx: QueryCtx, clientId: Id<'users'>): Promise<Paces> {
  return latestPaces(
    await ctx.db
      .query('enduranceResults')
      .withIndex('by_clientId_and_date', (q) => q.eq('clientId', clientId))
      .order('desc')
      .take(MAX_RESULTS_FOR_PACES),
  )
}

/**
 * The client's last endurance training, in the plan they follow or an earlier one, for a new one to
 * start from: the one done or added last. As it was when it was done, with that day.
 */
export async function lastEndurance(ctx: QueryCtx, clientId: Id<'users'>) {
  const added = (
    await ctx.db
      .query('trainings')
      .withIndex('by_clientId_and_kind', (q) => q.eq('clientId', clientId).eq('kind', 'endurance'))
      .order('desc')
      .take(MAX_TRAININGS_LOOKED_AT)
  ).find(({ endedAt }) => endedAt === undefined)
  // A section at the end of a strength training is no training of its own.
  const results = ctx.db
    .query('enduranceResults')
    .withIndex('by_clientId_and_isSection_and_date', (q) => q.eq('clientId', clientId).eq('isSection', false))
  const done = await results.order('desc').first()
  const isDoneLast = done && (!added || done.trainingId === added._id || done._creationTime > added._creationTime)
  if (!isDoneLast) return added ? { trainingId: added._id, name: added.name, parts: added.parts!, date: null } : null
  const training = (await ctx.db.get('trainings', done.trainingId))!
  return { trainingId: training._id, name: training.name, parts: done.planned, date: done.date }
}
