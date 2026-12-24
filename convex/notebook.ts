import { v } from 'convex/values'
import { internal } from './_generated/api'
import { internalMutation, mutation, query } from './_generated/server'
import {
  checkItem,
  deleteTicked,
  MAX_OPEN_ITEMS,
  MAX_SHOWN_TICKED,
  openItems,
  requireItem,
  requireRoomForItem,
  tickedItems,
} from './model/notebook'
import { currentUser, requireCoach } from './model/users'

/**
 * The signed-in coach's notebook: the open items, the oldest first, then the ticked ones, the last
 * ticked last. Null for anyone who isn't a coach. Nobody gets another's.
 */
export const mine = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      items: v.array(
        v.object({
          id: v.id('notebookItems'),
          text: v.string(),
          isTicked: v.boolean(),
          /** When it was written, in milliseconds. */
          at: v.number(),
        }),
      ),
      /** Whether there are ticked ones older than those in `items`. */
      hasMoreTicked: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    const user = await currentUser(ctx)
    if (user?.role !== 'coach') return null
    const open = await openItems(ctx, user._id).take(MAX_OPEN_ITEMS)
    const ticked = await tickedItems(ctx, user._id).take(MAX_SHOWN_TICKED + 1)
    return {
      items: [...open, ...ticked.slice(0, MAX_SHOWN_TICKED).reverse()].map(({ _id, _creationTime, text, tickedAt }) => ({
        id: _id,
        text,
        isTicked: tickedAt !== undefined,
        at: _creationTime,
      })),
      hasMoreTicked: ticked.length > MAX_SHOWN_TICKED,
    }
  },
})

export const create = mutation({
  args: { text: v.string() },
  returns: v.id('notebookItems'),
  handler: async (ctx, { text }) => {
    const { _id: coachId } = await requireCoach(ctx)
    await requireRoomForItem(ctx, coachId)
    return await ctx.db.insert('notebookItems', { coachId, text: checkItem(text) })
  },
})

export const update = mutation({
  args: { id: v.id('notebookItems'), text: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, text }) => {
    await requireItem(ctx, id)
    await ctx.db.patch('notebookItems', id, { text: checkItem(text) })
    return null
  },
})

/** Ticks an item off, or back on. */
export const setTicked = mutation({
  args: { id: v.id('notebookItems'), isTicked: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { id, isTicked }) => {
    const item = await requireItem(ctx, id)
    if ((item.tickedAt !== undefined) === isTicked) return null
    if (!isTicked) await requireRoomForItem(ctx, item.coachId)
    await ctx.db.patch('notebookItems', id, { tickedAt: isTicked ? Date.now() : undefined })
    return null
  },
})

/** Deletes an item for good. Nothing when it is gone already. */
export const remove = mutation({
  args: { id: v.id('notebookItems') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    await requireCoach(ctx)
    if (!(await ctx.db.get('notebookItems', id))) return null
    await requireItem(ctx, id)
    await ctx.db.delete('notebookItems', id)
    return null
  },
})

/** Deletes every ticked item for good, also those `mine` doesn't show. */
export const clearTicked = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const { _id: coachId } = await requireCoach(ctx)
    const upTo = Date.now()
    if (await deleteTicked(ctx, coachId, upTo)) {
      await ctx.scheduler.runAfter(0, internal.notebook.clearMore, { coachId, upTo })
    }
    return null
  },
})

/** Goes on with `clearTicked` where one transaction isn't enough. */
export const clearMore = internalMutation({
  args: { coachId: v.id('users'), upTo: v.number() },
  returns: v.null(),
  handler: async (ctx, { coachId, upTo }) => {
    if (await deleteTicked(ctx, coachId, upTo)) await ctx.scheduler.runAfter(0, internal.notebook.clearMore, { coachId, upTo })
    return null
  },
})
