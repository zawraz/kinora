import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { DEFAULT_BILLING_PLAN, type BillingPlanId } from './billingPlans'
import type { Role } from './roles'

/** The grant a user has now, or null when they are on the default plan. */
export async function activeGrant(ctx: QueryCtx, userId: Id<'users'>): Promise<Doc<'billingGrants'> | null> {
  return await ctx.db
    .query('billingGrants')
    .withIndex('by_userId_and_endedAt', (q) => q.eq('userId', userId).eq('endedAt', undefined))
    .unique()
}

/** The billing plan a user is on. */
export async function billingPlanIdOf(ctx: QueryCtx, userId: Id<'users'>, role: Role): Promise<BillingPlanId> {
  return (await activeGrant(ctx, userId))?.planId ?? DEFAULT_BILLING_PLAN[role]
}
