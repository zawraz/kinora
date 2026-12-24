import { paginationOptsValidator, paginationResultValidator } from 'convex/server'
import { v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { checkDate } from './model/dates'
import { checkGoal, currentGoals, goalToChange, MAX_GOALS, reachedGoals, requireGoal, requireRoomForGoal } from './model/goals'
import { clientOf, requireTrainingClient } from './model/trainings'
import { requireUser } from './model/users'

/**
 * Whose goals they are and the current ones, the newest first. Null for anyone but the client and
 * their current coach.
 */
export const ofClient = query({
  args: { clientId: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      id: v.id('users'),
      name: v.union(v.string(), v.null()),
      current: v.array(
        v.object({
          id: v.id('goals'),
          text: v.string(),
          addedOn: v.string(),
          /** When it was added, in milliseconds. */
          at: v.number(),
        }),
      ),
      /** Whether there are any for `reached` to give. */
      hasReached: v.boolean(),
    }),
  ),
  handler: async (ctx, args) => {
    const access = await clientOf(ctx, args.clientId)
    if (!access) return null
    const { _id: id, name } = access.client
    const current = await currentGoals(ctx, id).take(MAX_GOALS)
    return {
      id,
      name: name ?? null,
      current: current.map(({ _id, _creationTime, text, addedOn }) => ({ id: _id, text, addedOn, at: _creationTime })),
      hasReached: (await reachedGoals(ctx, id).first()) !== null,
    }
  },
})

/** The goals a client has reached, the last reached first. Empty for the same people. */
export const reached = query({
  args: { clientId: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(v.object({ id: v.id('goals'), text: v.string(), reachedOn: v.string() })),
  handler: async (ctx, { clientId, paginationOpts }) => {
    const access = await clientOf(ctx, clientId)
    if (!access) return { page: [], isDone: true, continueCursor: '' }
    const { page, ...rest } = await reachedGoals(ctx, access.client._id).paginate(paginationOpts)
    return {
      ...rest,
      page: page.map(({ _id, text, addedOn, reachedOn }) => ({ id: _id, text, reachedOn: reachedOn ?? addedOn })),
    }
  },
})

/** Adds a goal for a client. `date` is today where the coach is. */
export const create = mutation({
  args: { clientId: v.id('users'), text: v.string(), date: v.string() },
  returns: v.id('goals'),
  handler: async (ctx, { clientId, text, date }) => {
    await requireTrainingClient(ctx, clientId, 'changeGoals')
    await requireRoomForGoal(ctx, clientId)
    return await ctx.db.insert('goals', { clientId, text: checkGoal(text), addedOn: checkDate(date) })
  },
})

export const update = mutation({
  args: { id: v.id('goals'), text: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, text }) => {
    await requireGoal(ctx, id)
    await ctx.db.patch('goals', id, { text: checkGoal(text) })
    return null
  },
})

/** Ticks a goal off as reached. `date` is today where the coach is. */
export const reach = mutation({
  args: { id: v.id('goals'), date: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, date }) => {
    const goal = await requireGoal(ctx, id)
    if (goal.reachedAt !== undefined) return null
    await ctx.db.patch('goals', id, { reachedOn: checkDate(date), reachedAt: Date.now() })
    return null
  },
})

/** Makes a goal ticked off too early current again. */
export const unreach = mutation({
  args: { id: v.id('goals') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const goal = await requireGoal(ctx, id)
    if (goal.reachedAt === undefined) return null
    await requireRoomForGoal(ctx, goal.clientId)
    await ctx.db.patch('goals', id, { reachedOn: undefined, reachedAt: undefined })
    return null
  },
})

/**
 * Deletes a goal for good: one that no longer matters, not one that is reached. Nothing when it is
 * gone already, or of someone else's client, which must look the same.
 */
export const remove = mutation({
  args: { id: v.id('goals') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    await requireUser(ctx)
    if (await goalToChange(ctx, id)) await ctx.db.delete('goals', id)
    return null
  },
})
