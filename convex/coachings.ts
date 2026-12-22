import { v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { activeCoaching, arrangedClients } from './model/coachings'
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
