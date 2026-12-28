import { paginationOptsValidator, paginationResultValidator } from 'convex/server'
import { ConvexError, v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { checkPastDate } from './model/dates'
import {
  areSameLifts,
  areSameMaxes,
  checkHow,
  checkLifts,
  checkMaxes,
  heaviestOf,
  liftFinder,
  liftsInPlan,
  liftsToEnter,
  maxesOf,
  maxesOn,
  maxesToChange,
  maxPoints,
  maxTestOf,
  vLift,
  vMax,
  vShownLift,
} from './model/maxes'
import { clientOf, clientOfCoach, requireTrainingClient } from './model/trainings'
import { requireCoach, requireUser } from './model/users'

/*
 * A client's max lifts: the exercises their coach chose, and what the client could lift in them, in
 * kilograms. The client and their current coach see and change all results; anyone else gets the same
 * answers as for a client without any. The entries work like those in `convex/sizes.ts`.
 */

const vMaxes = v.array(vMax)
const vChosen = { how: v.union(v.string(), v.null()), exercises: v.array(vLift) }

/**
 * The test with every result, for its card, its graphs and for entering new ones. Null for the client
 * while there are no exercises on the list: for them there is no such test then.
 */
export const about = query({
  args: { clientId: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      /** How to do it in the coach's words; null for the app's own. */
      how: v.union(v.string(), v.null()),
      /** Those on the list, in its order. */
      exercises: v.array(vShownLift),
      /** Those that aren't on it but have results, the last one tested first. */
      others: v.array(vShownLift),
      /** The oldest first. */
      points: v.array(v.object({ day: v.string(), maxes: vMaxes })),
    }),
  ),
  handler: async (ctx, { clientId }) => {
    const access = await clientOf(ctx, clientId)
    if (!access) return null
    const { _id } = access.client
    const { how = null, exercises: chosen = [] } = (await maxTestOf(ctx, _id)) ?? {}
    if (access.viewer === 'client' && chosen.length === 0) return null
    const points = await maxPoints(ctx, _id)
    const tested = new Set(points.toReversed().flatMap(({ maxes }) => maxes.map(({ exercise }) => exercise)))
    const find = await liftFinder(ctx, _id)
    return {
      how,
      exercises: await Promise.all(chosen.map(find)),
      others: await Promise.all([...tested].filter((id) => !chosen.includes(id)).map(find)),
      points,
    }
  },
})

/** The exercises in the client's plan that their coach can put on the list; empty for anyone else. */
export const suggested = query({
  args: { clientId: v.string() },
  returns: v.array(v.object({ id: vLift, name: v.string() })),
  handler: async (ctx, { clientId }) => {
    const access = await clientOfCoach(ctx, clientId)
    return access ? await liftsInPlan(ctx, access.client._id, (await requireCoach(ctx))._id) : []
  },
})

/** The heaviest weight from the client's trainings, for each exercise on the list that has one. */
export const heaviest = query({
  args: { clientId: v.string() },
  returns: vMaxes,
  handler: async (ctx, { clientId }) => {
    const access = await clientOf(ctx, clientId)
    if (!access) return []
    return await heaviestOf(ctx, access.client._id, (await maxTestOf(ctx, access.client._id))?.exercises ?? [])
  },
})

/**
 * Sets the exercises on a client's list and how to do the test. Results of one that is taken off stay.
 * `seen` is what the coach saw: when it has changed since, nothing is stored.
 */
export const choose = mutation({
  args: { clientId: v.id('users'), ...vChosen, seen: v.object(vChosen) },
  returns: v.null(),
  handler: async (ctx, { clientId, how, exercises, seen }) => {
    await requireTrainingClient(ctx, clientId, 'changeTests')
    const { _id: coachId } = await requireCoach(ctx)
    const test = await maxTestOf(ctx, clientId)
    const before = { how: test?.how ?? null, exercises: test?.exercises ?? [] }
    const text = checkHow(how)
    if (before.how !== seen.how || !areSameLifts(before.exercises, seen.exercises)) throw new ConvexError({ code: 'TEST_CHANGED' })
    const fields = { how: text ?? undefined, exercises: await checkLifts(ctx, exercises, before.exercises, coachId) }
    if (test) await ctx.db.patch('maxTests', test._id, fields)
    else await ctx.db.insert('maxTests', { clientId, ...fields })
    return null
  },
})

/** What is entered for one day already, to say so before it is replaced. Null for nothing. */
export const onDay = query({
  args: { clientId: v.string(), date: v.string() },
  returns: v.union(v.null(), v.object({ id: v.id('maxResults'), maxes: vMaxes })),
  handler: async (ctx, { clientId, date }) => {
    const access = await clientOf(ctx, clientId)
    const entry = access && (await maxesOn(ctx, access.client._id, date))
    return entry && { id: entry._id, maxes: entry.maxes }
  },
})

/** One entry as it is now, for the form that is open for it. Null when it is gone. */
export const byId = query({
  args: { id: v.id('maxResults') },
  returns: v.union(v.null(), v.object({ date: v.string(), maxes: vMaxes })),
  handler: async (ctx, { id }) => {
    const entry = await maxesToChange(ctx, id)
    return entry && { date: entry.date, maxes: entry.maxes }
  },
})

/** Every entry, the newest day first. `at` is when it was first entered, in milliseconds. */
export const entries = query({
  args: { clientId: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(v.object({ id: v.id('maxResults'), date: v.string(), maxes: vMaxes, at: v.number() })),
  handler: async (ctx, { clientId, paginationOpts }) => {
    const access = await clientOf(ctx, clientId)
    if (!access) return { page: [], isDone: true, continueCursor: '' }
    const { page, ...rest } = await maxesOf(ctx, access.client._id).paginate(paginationOpts)
    return { ...rest, page: page.map(({ _id, _creationTime, date, maxes }) => ({ id: _id, date, maxes, at: _creationTime })) }
  },
})

/**
 * Enters the maxes of a day. A day has one entry, so they take the place of the one the person has
 * `seen` there, also of what is skipped now, and are then by whoever saved them. Any other entry is
 * refused. What the day has of exercises nobody can be asked for now, such as one off the list, stays.
 */
export const save = mutation({
  args: {
    clientId: v.id('users'),
    date: v.string(),
    maxes: vMaxes,
    seen: v.union(v.null(), v.object({ id: v.id('maxResults'), maxes: vMaxes })),
  },
  returns: v.id('maxResults'),
  handler: async (ctx, { clientId, date, maxes, seen }) => {
    await requireTrainingClient(ctx, clientId, 'changeTestResults')
    const { _id: authorId } = await requireUser(ctx)
    const canEnter = await liftsToEnter(ctx, clientId)
    const entry = { date: checkPastDate(date), maxes: checkMaxes(maxes, canEnter), authorId }
    const taken = await maxesOn(ctx, clientId, date)
    if (!taken) return await ctx.db.insert('maxResults', { clientId, ...entry })
    if (taken._id !== seen?.id || !areSameMaxes(taken.maxes, seen.maxes)) throw new ConvexError({ code: 'DAY_TAKEN' })
    const kept = taken.maxes.filter(({ exercise }) => !canEnter.has(exercise))
    await ctx.db.patch('maxResults', taken._id, { ...entry, maxes: [...entry.maxes, ...kept] })
    return taken._id
  },
})

/**
 * Corrects an entry; it stays by whoever added it. `maxes` are all of them, so one left out is no longer
 * there. They can be of what is on the list and of what the entry has. It can't move to a day that has
 * another entry, which would disappear. `seen` is the entry as the person saw it: one that has changed
 * since is refused.
 */
export const update = mutation({
  args: {
    id: v.id('maxResults'),
    date: v.optional(v.string()),
    maxes: v.optional(vMaxes),
    seen: v.object({ date: v.string(), maxes: vMaxes }),
  },
  returns: v.null(),
  handler: async (ctx, { id, date, maxes, seen }) => {
    const entry = await maxesToChange(ctx, id)
    if (!entry) throw new ConvexError({ code: 'RESULT_NOT_FOUND' })
    const canEnter = await liftsToEnter(ctx, entry.clientId)
    for (const { exercise } of entry.maxes) canEnter.add(exercise)
    const change = {
      ...(date !== undefined && { date: checkPastDate(date) }),
      ...(maxes !== undefined && { maxes: checkMaxes(maxes, canEnter) }),
    }
    if (entry.date !== seen.date || !areSameMaxes(entry.maxes, seen.maxes)) throw new ConvexError({ code: 'RESULT_CHANGED' })
    const taken = date === undefined ? null : await maxesOn(ctx, entry.clientId, date)
    if (taken && taken._id !== id) throw new ConvexError({ code: 'DAY_TAKEN' })
    await ctx.db.patch('maxResults', id, change)
    return null
  },
})

/** Deletes an entry for good, and says whether it did. Nothing when it is gone already, or of someone else, which must look the same. */
export const remove = mutation({
  args: { id: v.id('maxResults') },
  returns: v.boolean(),
  handler: async (ctx, { id }) => {
    await requireUser(ctx)
    if (!(await maxesToChange(ctx, id))) return false
    await ctx.db.delete('maxResults', id)
    return true
  },
})
