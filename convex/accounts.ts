import { v } from 'convex/values'
import { internal } from './_generated/api'
import { internalMutation, mutation, query } from './_generated/server'
import { beginDeletion, deleteRows, deletionOf, OVERDUE_AFTER_MS, SESSIONS_KEPT_MS, STALLED_AFTER_MS } from './model/deletions'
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

/**
 * Whose account was deleted while this device was signed in to it, so that it can forget what it keeps of
 * them; null for anyone else. `users.me` can't tell: it is null after any sign-out too. Only a token of
 * that very session gets the answer, and no session of anyone else is ever in the table.
 */
export const deletedHere = query({
  args: {},
  returns: v.union(v.id('users'), v.null()),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity()
    if (!identity) return null
    // What `getAuthUserId` looks the session up by.
    const { subject: sessionId } = identity
    const ended = await ctx.db
      .query('endedSessions')
      .withIndex('by_sessionId', (q) => q.eq('sessionId', sessionId))
      .unique()
    return ended?.userId ?? null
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
/** And how many ended sessions it deletes, the oldest first; one user has at most 100. */
const SESSIONS_AT_ONCE = 1000

/**
 * Goes on with deleting data where a step failed and so didn't lead to the next one, and deletes the ended
 * sessions that `deletedHere` no longer needs.
 */
export const resumeDeletions = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const stalled = await ctx.db
      .query('deletions')
      .withIndex('by_steppedAt', (q) => q.lt('steppedAt', Date.now() - STALLED_AFTER_MS))
      .take(RESUMED_AT_ONCE)
    for (const { _id, _creationTime, userId } of stalled) {
      if (Date.now() - _creationTime > OVERDUE_AFTER_MS) console.error('The data of a deleted account is still there after a day:', userId)
      // One that keeps failing goes behind the others.
      await ctx.db.patch('deletions', _id, { steppedAt: Date.now() })
      await ctx.scheduler.runAfter(0, internal.accounts.deleteData, { userId })
    }
    const ended = await ctx.db
      .query('endedSessions')
      .withIndex('by_creation_time', (q) => q.lt('_creationTime', Date.now() - SESSIONS_KEPT_MS))
      .take(SESSIONS_AT_ONCE)
    for (const { _id } of ended) await ctx.db.delete('endedSessions', _id)
    return null
  },
})
