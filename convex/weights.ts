import { paginationOptsValidator, paginationResultValidator } from 'convex/server'
import { ConvexError, v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { checkPastDate } from './model/dates'
import { addedByFinder, fromTenths, vAddedBy } from './model/measurements'
import { clientOf, requireTrainingClient } from './model/trainings'
import { firstNameOf, requireUser } from './model/users'
import { checkWeight, dayTaken, MAX_GRAPH_ENTRIES, weightOn, weightsOf, weightToChange } from './model/weights'

/** Whose weight it is. Null for anyone but the client and their current coach. */
export const about = query({
  args: { clientId: v.string() },
  returns: v.union(
    v.null(),
    v.object({ id: v.id('users'), name: v.union(v.string(), v.null()), firstName: v.union(v.string(), v.null()) }),
  ),
  handler: async (ctx, { clientId }) => {
    const access = await clientOf(ctx, clientId)
    if (!access) return null
    const { _id: id, name } = access.client
    // The first name as the coach sees it, so not the one in the client's Google account.
    return { id, name: name ?? null, firstName: firstNameOf({ name }) }
  },
})

/** The weight of the newest day, in kilograms. Null without any, and for the same people. */
export const last = query({
  args: { clientId: v.string() },
  returns: v.union(v.null(), v.number()),
  handler: async (ctx, { clientId }) => {
    const access = await clientOf(ctx, clientId)
    const entry = access && (await weightsOf(ctx, access.client._id).first())
    return entry && fromTenths(entry.tenths)
  },
})

/** What is entered for one day already, to say so before it is replaced. Null for nothing, and for the same people. */
export const onDay = query({
  args: { clientId: v.string(), date: v.string() },
  returns: v.union(v.null(), v.object({ id: v.id('weights'), kg: v.number() })),
  handler: async (ctx, { clientId, date }) => {
    const access = await clientOf(ctx, clientId)
    const entry = access && (await weightOn(ctx, access.client._id, date))
    return entry && { id: entry._id, kg: fromTenths(entry.tenths) }
  },
})

/** One entry as it is now, for the form that is open for it. Null when it is gone, and for the same people. */
export const byId = query({
  args: { id: v.id('weights') },
  returns: v.union(v.null(), v.object({ date: v.string(), kg: v.number() })),
  handler: async (ctx, { id }) => {
    const entry = await weightToChange(ctx, id)
    return entry && { date: entry.date, kg: fromTenths(entry.tenths) }
  },
})

/** Every entry, the newest day first. Empty for the same people. */
export const entries = query({
  args: { clientId: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    v.object({
      id: v.id('weights'),
      date: v.string(),
      kg: v.number(),
      /** When it was first entered, in milliseconds. */
      at: v.number(),
      addedBy: vAddedBy,
    }),
  ),
  handler: async (ctx, { clientId, paginationOpts }) => {
    const access = await clientOf(ctx, clientId)
    if (!access) return { page: [], isDone: true, continueCursor: '' }
    const { page, ...rest } = await weightsOf(ctx, access.client._id).paginate(paginationOpts)
    const addedBy = await addedByFinder(ctx, access)
    return {
      ...rest,
      page: await Promise.all(
        page.map(async ({ _id, _creationTime, date, tenths, authorId }) => ({
          id: _id,
          date,
          kg: fromTenths(tenths),
          at: _creationTime,
          addedBy: await addedBy(authorId),
        })),
      ),
    }
  },
})

/** The weight on every day that has one, from a day on or from the very first one, the oldest first. Empty for the same people. */
export const graph = query({
  args: { clientId: v.string(), from: v.union(v.string(), v.null()) },
  returns: v.object({
    points: v.array(v.object({ day: v.string(), kg: v.number() })),
    /** False when there are more than fit: these are then the newest. */
    isAll: v.boolean(),
  }),
  handler: async (ctx, { clientId, from }) => {
    const access = await clientOf(ctx, clientId)
    if (!access) return { points: [], isAll: true }
    const found = await weightsOf(ctx, access.client._id, from).take(MAX_GRAPH_ENTRIES + 1)
    return {
      points: found
        .slice(0, MAX_GRAPH_ENTRIES)
        .reverse()
        .map(({ date, tenths }) => ({ day: date, kg: fromTenths(tenths) })),
      isAll: found.length <= MAX_GRAPH_ENTRIES,
    }
  },
})

/**
 * Enters the weight of a day. A day has one entry, so it takes the place of the one the person has
 * `seen` there, and is then by whoever saved it. Any other one is refused: the person has not been told
 * of it, such as when the other one has just entered or changed theirs.
 */
export const save = mutation({
  args: { clientId: v.id('users'), date: v.string(), kg: v.number(), seen: v.union(v.null(), v.object({ id: v.id('weights'), kg: v.number() })) },
  returns: v.id('weights'),
  handler: async (ctx, { clientId, date, kg, seen }) => {
    await requireTrainingClient(ctx, clientId, 'changeMeasurements')
    const { _id: authorId } = await requireUser(ctx)
    const entry = { date: checkPastDate(date), tenths: checkWeight(kg), authorId }
    const taken = await weightOn(ctx, clientId, date)
    if (!taken) return await ctx.db.insert('weights', { clientId, ...entry })
    if (taken._id !== seen?.id || fromTenths(taken.tenths) !== seen.kg) throw dayTaken(taken)
    await ctx.db.patch('weights', taken._id, entry)
    return taken._id
  },
})

/**
 * Corrects an entry, only in what is given; it stays by whoever added it. It can't move to a day that
 * has another one, which would disappear. `seen` is the entry as the person saw it: one that has changed
 * since is refused, so that nothing is overwritten unseen.
 */
export const update = mutation({
  args: {
    id: v.id('weights'),
    date: v.optional(v.string()),
    kg: v.optional(v.number()),
    seen: v.object({ date: v.string(), kg: v.number() }),
  },
  returns: v.null(),
  handler: async (ctx, { id, date, kg, seen }) => {
    const entry = await weightToChange(ctx, id)
    if (!entry) throw new ConvexError({ code: 'WEIGHT_NOT_FOUND' })
    const change = {
      ...(date !== undefined && { date: checkPastDate(date) }),
      ...(kg !== undefined && { tenths: checkWeight(kg) }),
    }
    if (entry.date !== seen.date || fromTenths(entry.tenths) !== seen.kg) throw new ConvexError({ code: 'WEIGHT_CHANGED' })
    const taken = date === undefined ? null : await weightOn(ctx, entry.clientId, date)
    if (taken && taken._id !== id) throw dayTaken(taken)
    await ctx.db.patch('weights', id, change)
    return null
  },
})

/** Deletes an entry for good, and says whether it did. Nothing when it is gone already, or of someone else, which must look the same. */
export const remove = mutation({
  args: { id: v.id('weights') },
  returns: v.boolean(),
  handler: async (ctx, { id }) => {
    await requireUser(ctx)
    if (!(await weightToChange(ctx, id))) return false
    await ctx.db.delete('weights', id)
    return true
  },
})
