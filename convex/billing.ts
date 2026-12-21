import { ConvexError, v } from 'convex/values'
import { internalMutation, query } from './_generated/server'
import { activeGrant, billingPlanIdOf } from './model/billing'
import { BILLING_PLANS, vBillingPlanId, vLimits, vPrice } from './model/billingPlans'
import { currentUser } from './model/users'

/** The signed-in user's billing plan; null when signed out or before a role is chosen. */
export const current = query({
  args: {},
  returns: v.union(v.null(), v.object({ id: vBillingPlanId, price: vPrice, limits: vLimits })),
  handler: async (ctx) => {
    const user = await currentUser(ctx)
    if (!user?.role) return null
    const id = await billingPlanIdOf(ctx, user._id, user.role)
    const { price, limits } = BILLING_PLANS[id]
    return { id, price, limits }
  },
})

/**
 * Puts a user on a billing plan, in place of the one they have. Internal: a payment provider's
 * webhook calls it once a payment goes through, or run it by hand from the Convex dashboard.
 */
export const grant = internalMutation({
  args: { userId: v.id('users'), planId: vBillingPlanId },
  returns: v.null(),
  handler: async (ctx, { userId, planId }) => {
    const user = await ctx.db.get('users', userId)
    if (!user?.role || !BILLING_PLANS[planId].roles.includes(user.role)) {
      throw new ConvexError({ code: 'PLAN_NOT_AVAILABLE' })
    }
    const active = await activeGrant(ctx, userId)
    if (active?.planId === planId) return null
    if (active) await ctx.db.patch('billingGrants', active._id, { endedAt: Date.now() })
    await ctx.db.insert('billingGrants', { userId, planId })
    return null
  },
})

/** Ends a user's billing plan, for example when a subscription lapses: back to the default one. */
export const endGrant = internalMutation({
  args: { userId: v.id('users') },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    const active = await activeGrant(ctx, userId)
    if (active) await ctx.db.patch('billingGrants', active._id, { endedAt: Date.now() })
    return null
  },
})
