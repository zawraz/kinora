import { v } from 'convex/values'
import { query } from './_generated/server'
import { activeClients, activeCoaching } from './model/coachings'
import { currentUser } from './model/users'

/** More than one coach can look after; past it the list needs pages. */
const MAX_CLIENTS_SHOWN = 200

const vName = v.union(v.string(), v.null())

/** The signed-in coach's clients, oldest first; empty for anyone else. */
export const clients = query({
  args: {},
  returns: v.array(v.object({ id: v.id('users'), name: vName })),
  handler: async (ctx) => {
    const user = await currentUser(ctx)
    if (user?.role !== 'coach') return []
    const coachings = await activeClients(ctx, user._id, MAX_CLIENTS_SHOWN)
    return await Promise.all(
      coachings.map(async ({ clientId }) => ({
        id: clientId,
        name: (await ctx.db.get('users', clientId))?.name ?? null,
      })),
    )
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
