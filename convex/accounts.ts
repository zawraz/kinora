import { v } from 'convex/values'
import { internal } from './_generated/api'
import { internalMutation, mutation } from './_generated/server'
import { beginDeletion, deleteRows, deletionOf, STALLED_AFTER_MS } from './model/deletions'
import { requireUser } from './model/users'

/**
 * Deletes the signed-in user's account for good, with all their data. They are signed out on every device
 * and gone for everyone at once; their rows are deleted right after that. See `convex/model/deletions.ts`.
 */
export const remove = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const { _id: userId } = await requireUser(ctx)
    await beginDeletion(ctx, userId)
    await ctx.scheduler.runAfter(0, internal.accounts.deleteData, { userId })
    return null
  },
})

/** Deletes the next rows of someone whose account is deleted, and goes on until there are none. */
export const deleteData = internalMutation({
  args: { userId: v.id('users') },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const deletion = await deletionOf(ctx, userId)
    // Nothing brings the rows back, so never those of someone who still has an account.
    if (!deletion || (await ctx.db.get('users', userId))) return null
    if (await deleteRows(ctx, userId)) {
      await ctx.db.delete('deletions', deletion._id)
      return null
    }
    await ctx.db.patch('deletions', deletion._id, { steppedAt: Date.now() })
    await ctx.scheduler.runAfter(0, internal.accounts.deleteData, { userId })
    return null
  },
})

/** How many stopped deletions one run of the job starts again, those that stopped first. */
const RESUMED_AT_ONCE = 100

/** Goes on with deleting data where a step failed and so didn't lead to the next one. */
export const resumeDeletions = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const stalled = await ctx.db
      .query('deletions')
      .withIndex('by_steppedAt', (q) => q.lt('steppedAt', Date.now() - STALLED_AFTER_MS))
      .take(RESUMED_AT_ONCE)
    for (const { _id, userId } of stalled) {
      // One that keeps failing goes behind the others.
      await ctx.db.patch('deletions', _id, { steppedAt: Date.now() })
      await ctx.scheduler.runAfter(0, internal.accounts.deleteData, { userId })
    }
    return null
  },
})
