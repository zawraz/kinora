import { v } from 'convex/values'
import { mutation } from './_generated/server'
import { checkCycle, vCycle } from './model/cycles'
import { checkNewCycle, ensureProgram } from './model/programs'
import { requireTrainingClient } from './model/trainings'

/** Sets how a client's plan is spread over time. Steps the client has begun must stay. */
export const setCycle = mutation({
  args: { clientId: v.id('users'), cycle: vCycle },
  returns: v.null(),
  handler: async (ctx, { clientId, cycle }) => {
    await requireTrainingClient(ctx, clientId, 'changePlan')
    const program = await ensureProgram(ctx, clientId)
    await checkNewCycle(ctx, program, checkCycle(cycle))
    await ctx.db.patch('programs', program._id, { cycle })
    return null
  },
})
