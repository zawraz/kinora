import { paginationOptsValidator, paginationResultValidator } from 'convex/server'
import { ConvexError, v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { checkPastDate } from './model/dates'
import { addedByFinder, vAddedBy } from './model/measurements'
import { areSameSizes, checkSizes, dayHasSizes, graphOf, inCentimetres, sizesOf, sizesOn, sizesToChange, vSizes } from './model/sizes'
import { clientOf, requireTrainingClient } from './model/trainings'
import { requireUser } from './model/users'

/*
 * A client's body measurements, in centimetres. The client and their current coach see and change all
 * of them; anyone else gets the same answers as for a client without any. `convex/weights.ts` works
 * the same way.
 */

/** The day of the newest entry and who entered it. Null without any. */
export const last = query({
  args: { clientId: v.string() },
  returns: v.union(v.null(), v.object({ date: v.string(), addedBy: vAddedBy })),
  handler: async (ctx, { clientId }) => {
    const access = await clientOf(ctx, clientId)
    const entry = access && (await sizesOf(ctx, access.client._id).first())
    return entry && { date: entry.date, addedBy: await (await addedByFinder(ctx, access))(entry.authorId) }
  },
})

/** What is entered for one day already, to say so before it is replaced. Null for nothing. */
export const onDay = query({
  args: { clientId: v.string(), date: v.string() },
  returns: v.union(v.null(), v.object({ id: v.id('sizes'), sizes: vSizes })),
  handler: async (ctx, { clientId, date }) => {
    const access = await clientOf(ctx, clientId)
    const entry = access && (await sizesOn(ctx, access.client._id, date))
    return entry && { id: entry._id, sizes: inCentimetres(entry.tenths) }
  },
})

/** One entry as it is now, for the form that is open for it. Null when it is gone. */
export const byId = query({
  args: { id: v.id('sizes') },
  returns: v.union(v.null(), v.object({ date: v.string(), sizes: vSizes })),
  handler: async (ctx, { id }) => {
    const entry = await sizesToChange(ctx, id)
    return entry && { date: entry.date, sizes: inCentimetres(entry.tenths) }
  },
})

/** Every entry, the newest day first. */
export const entries = query({
  args: { clientId: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    v.object({
      id: v.id('sizes'),
      date: v.string(),
      sizes: vSizes,
      /** When it was first entered, in milliseconds. */
      at: v.number(),
      addedBy: vAddedBy,
    }),
  ),
  handler: async (ctx, { clientId, paginationOpts }) => {
    const access = await clientOf(ctx, clientId)
    if (!access) return { page: [], isDone: true, continueCursor: '' }
    const { page, ...rest } = await sizesOf(ctx, access.client._id).paginate(paginationOpts)
    const addedBy = await addedByFinder(ctx, access)
    return {
      ...rest,
      page: await Promise.all(
        page.map(async ({ _id, _creationTime, date, tenths, authorId }) => ({
          id: _id,
          date,
          sizes: inCentimetres(tenths),
          at: _creationTime,
          addedBy: await addedBy(authorId),
        })),
      ),
    }
  },
})

/** The measurements of every day that has any, the oldest first, and always the first of each measure. */
export const graph = query({
  args: { clientId: v.string() },
  returns: v.object({
    points: v.array(v.object({ day: v.string(), sizes: vSizes })),
    /** False when there are more than fit: some between the first ones and the newest are then left out. */
    isAll: v.boolean(),
  }),
  handler: async (ctx, { clientId }) => {
    const access = await clientOf(ctx, clientId)
    return access ? await graphOf(ctx, access.client._id) : { points: [], isAll: true }
  },
})

/**
 * Enters the measurements of a day. A day has one entry, so they take the place of the whole one the
 * person has `seen` there, also of what is skipped now, and are then by whoever saved them. Any other
 * entry is refused, as the person has not been told of it.
 */
export const save = mutation({
  args: {
    clientId: v.id('users'),
    date: v.string(),
    sizes: vSizes,
    seen: v.union(v.null(), v.object({ id: v.id('sizes'), sizes: vSizes })),
  },
  returns: v.id('sizes'),
  handler: async (ctx, { clientId, date, sizes, seen }) => {
    await requireTrainingClient(ctx, clientId, 'changeMeasurements')
    const { _id: authorId } = await requireUser(ctx)
    const entry = { date: checkPastDate(date), tenths: checkSizes(sizes), authorId }
    const taken = await sizesOn(ctx, clientId, date)
    if (!taken) return await ctx.db.insert('sizes', { clientId, ...entry })
    if (taken._id !== seen?.id || !areSameSizes(inCentimetres(taken.tenths), seen.sizes)) throw dayHasSizes(taken)
    await ctx.db.patch('sizes', taken._id, entry)
    return taken._id
  },
})

/**
 * Corrects an entry; it stays by whoever added it. `sizes` are all of them, so one left out is no
 * longer measured. It can't move to a day that has another entry, which would disappear. `seen` is
 * the entry as the person saw it: one that has changed since is refused.
 */
export const update = mutation({
  args: {
    id: v.id('sizes'),
    date: v.optional(v.string()),
    sizes: v.optional(vSizes),
    seen: v.object({ date: v.string(), sizes: vSizes }),
  },
  returns: v.null(),
  handler: async (ctx, { id, date, sizes, seen }) => {
    const entry = await sizesToChange(ctx, id)
    if (!entry) throw new ConvexError({ code: 'SIZES_NOT_FOUND' })
    const change = {
      ...(date !== undefined && { date: checkPastDate(date) }),
      ...(sizes !== undefined && { tenths: checkSizes(sizes) }),
    }
    if (entry.date !== seen.date || !areSameSizes(inCentimetres(entry.tenths), seen.sizes)) {
      throw new ConvexError({ code: 'SIZES_CHANGED' })
    }
    const taken = date === undefined ? null : await sizesOn(ctx, entry.clientId, date)
    if (taken && taken._id !== id) throw dayHasSizes(taken)
    await ctx.db.patch('sizes', id, change)
    return null
  },
})

/** Deletes an entry for good, and says whether it did. Nothing when it is gone already, or of someone else, which must look the same. */
export const remove = mutation({
  args: { id: v.id('sizes') },
  returns: v.boolean(),
  handler: async (ctx, { id }) => {
    await requireUser(ctx)
    if (!(await sizesToChange(ctx, id))) return false
    await ctx.db.delete('sizes', id)
    return true
  },
})
