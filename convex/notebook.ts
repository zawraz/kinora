import { v } from 'convex/values'
import { internal } from './_generated/api'
import { internalMutation, mutation, query } from './_generated/server'
import {
  arrangeReminders,
  byDeadline,
  checkItem,
  deadlineFields,
  deadlineOf,
  deleteTicked,
  MAX_OPEN_ITEMS,
  MAX_SHOWN_TICKED,
  openItems,
  requireItem,
  requireRoomForItem,
  tickedItems,
  vDeadline,
} from './model/notebook'
import { notify } from './model/notifications'
import { currentUser, requireCoach } from './model/users'

/**
 * The signed-in coach's notebook: the open items, the soonest deadline first, then the ticked ones, the last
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
          deadline: v.union(vDeadline, v.null()),
          /** When it was written, in milliseconds. */
          at: v.number(),
        }),
      ),
      /** Whether there are ticked ones older than those in `items`. */
      hasMoreTicked: v.boolean(),
      /** When the last one was ticked, for `clearTicked`; null when none is. */
      newestTickedAt: v.union(v.number(), v.null()),
    }),
  ),
  handler: async (ctx) => {
    const user = await currentUser(ctx)
    if (user?.role !== 'coach') return null
    const open = (await openItems(ctx, user._id).take(MAX_OPEN_ITEMS)).sort(byDeadline)
    const ticked = await tickedItems(ctx, user._id).take(MAX_SHOWN_TICKED + 1)
    return {
      items: [...open, ...ticked.slice(0, MAX_SHOWN_TICKED).reverse()].map((item) => ({
        id: item._id,
        text: item.text,
        isTicked: item.tickedAt !== undefined,
        deadline: deadlineOf(item),
        at: item._creationTime,
      })),
      hasMoreTicked: ticked.length > MAX_SHOWN_TICKED,
      newestTickedAt: ticked[0]?.tickedAt ?? null,
    }
  },
})

export const create = mutation({
  args: { text: v.string(), deadline: v.optional(v.union(vDeadline, v.null())) },
  returns: v.id('notebookItems'),
  handler: async (ctx, { text, deadline = null }) => {
    const { _id: coachId } = await requireCoach(ctx)
    await requireRoomForItem(ctx, coachId)
    const id = await ctx.db.insert('notebookItems', { coachId, text: checkItem(text), ...deadlineFields(deadline) })
    if (deadline) await arrangeReminders(ctx, id, deadline)
    return id
  },
})

export const update = mutation({
  /** Without `deadline` it stays as it is: an app still open in an older version doesn't know of it. */
  args: { id: v.id('notebookItems'), text: v.string(), deadline: v.optional(v.union(vDeadline, v.null())) },
  returns: v.null(),
  handler: async (ctx, { id, text, deadline }) => {
    const item = await requireItem(ctx, id)
    await ctx.db.patch('notebookItems', id, { text: checkItem(text), ...(deadline !== undefined && deadlineFields(deadline)) })
    if (deadline && deadline.at !== item.dueAt) await arrangeReminders(ctx, id, deadline)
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

/** Deletes an item for good. Nothing when it is gone already, or another's, which must look the same. */
export const remove = mutation({
  args: { id: v.id('notebookItems') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const { _id: coachId } = await requireCoach(ctx)
    const item = await ctx.db.get('notebookItems', id)
    if (item?.coachId === coachId) await ctx.db.delete('notebookItems', id)
    return null
  },
})

/**
 * Deletes for good the items ticked by `upTo`, also those `mine` doesn't show. What was ticked later,
 * or has been unticked meanwhile, stays.
 */
export const clearTicked = mutation({
  args: { upTo: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { _id: coachId } = await requireCoach(ctx)
    const upTo = Math.min(args.upTo, Date.now())
    if (await deleteTicked(ctx, coachId, upTo)) {
      await ctx.scheduler.runAfter(0, internal.notebook.clearMore, { coachId, upTo })
    }
    return null
  },
})

/**
 * Tells the coach about a note's deadline, arranged for the moment `at`. Not when the note is ticked
 * off or gone by then, or has another deadline, nor twice when it got the same one back.
 */
export const remind = internalMutation({
  args: { id: v.id('notebookItems'), kind: v.union(v.literal('noteSoon'), v.literal('noteDue')), dueAt: v.number(), at: v.number() },
  returns: v.null(),
  handler: async (ctx, { id, kind, dueAt, at }) => {
    const item = await ctx.db.get('notebookItems', id)
    if (!item || item.tickedAt !== undefined || item.dueAt !== dueAt || item.toldAt === at) return null
    const coach = await ctx.db.get('users', item.coachId)
    if (coach?.role !== 'coach') return null
    await ctx.db.patch('notebookItems', id, { toldAt: at })
    await notify(ctx, item.coachId, kind, '/notes')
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
