import { v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { activeCoaching, arrangedClients } from './model/coachings'
import { newComments } from './model/comments'
import { addDays, checkDate } from './model/dates'
import { progressOf } from './model/programs'
import { currentUser, requireCoach } from './model/users'

const vName = v.union(v.string(), v.null())

/** The signed-in coach's clients, in the coach's order, then the new ones; empty for anyone else. */
export const clients = query({
  args: {},
  returns: v.array(v.object({ id: v.id('users'), name: vName })),
  handler: async (ctx) => {
    const user = await currentUser(ctx)
    if (user?.role !== 'coach') return []
    const coachings = await arrangedClients(ctx, user._id)
    return await Promise.all(
      coachings.map(async ({ clientId }) => ({
        id: clientId,
        name: (await ctx.db.get('users', clientId))?.name ?? null,
      })),
    )
  },
})

/** Far more trainings than one person does in a week. */
const MAX_WEEK_COMPLETIONS = 50

/**
 * The signed-in coach's clients like `clients`, each with how they are doing. `weekStart` is the
 * first day of the week to count.
 */
export const board = query({
  args: { weekStart: v.string() },
  returns: v.array(
    v.object({
      id: v.id('users'),
      name: vName,
      hasPlan: v.boolean(),
      /** The step the client is at, from 1; null after the last one. */
      step: v.union(v.number(), v.null()),
      steps: v.number(),
      /** Whether the client waits for trainings in the step they are at. */
      isStepEmpty: v.boolean(),
      isPeriodized: v.boolean(),
      /** The mesocycle the client is in; null without any, and after the last step. */
      mesocycle: v.union(v.string(), v.null()),
      /** Trainings in the whole cycle: completed, skipped, and how many there are. */
      completed: v.number(),
      skipped: v.number(),
      all: v.number(),
      completedThisWeek: v.number(),
      /** How many finished steps the coach hasn't reviewed. */
      toReview: v.number(),
      newComments: v.number(),
    }),
  ),
  handler: async (ctx, { weekStart }) => {
    const user = await currentUser(ctx)
    if (user?.role !== 'coach') return []
    const from = checkDate(weekStart)
    return await Promise.all(
      (await arrangedClients(ctx, user._id)).map(async ({ clientId }) => {
        const week = await ctx.db
          .query('completions')
          .withIndex('by_clientId_and_date', (q) => q.eq('clientId', clientId).gte('date', from).lt('date', addDays(from, 7)))
          .take(MAX_WEEK_COMPLETIONS)
        return {
          id: clientId,
          name: (await ctx.db.get('users', clientId))?.name ?? null,
          ...(await progressOf(ctx, clientId)),
          completedThisWeek: week.filter(({ isSkipped }) => !isSkipped).length,
          newComments: (await newComments(ctx, clientId)).length,
        }
      }),
    )
  },
})

/**
 * Puts the signed-in coach's clients in this order. Anyone who isn't their client is ignored, and a
 * client left out, such as one who has just joined, comes after the others.
 */
export const arrange = mutation({
  args: { clientIds: v.array(v.id('users')) },
  returns: v.null(),
  handler: async (ctx, { clientIds }) => {
    const coach = await requireCoach(ctx)
    for (const { _id, clientId, position } of await arrangedClients(ctx, coach._id)) {
      const index = clientIds.indexOf(clientId)
      const next = index === -1 ? undefined : index
      if (next !== position) await ctx.db.patch('coachings', _id, { position: next })
    }
    return null
  },
})

/** The signed-in client's coach; null when they have none. */
export const coach = query({
  args: {},
  returns: v.union(v.null(), v.object({ name: vName })),
  handler: async (ctx) => {
    const user = await currentUser(ctx)
    const coaching = user?.role === 'client' ? await activeCoaching(ctx, user._id) : null
    if (!coaching) return null
    return { name: (await ctx.db.get('users', coaching.coachId))?.name ?? null }
  },
})
