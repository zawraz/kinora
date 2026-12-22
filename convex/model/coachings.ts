import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { billingPlanIdOf } from './billing'
import { BILLING_PLANS, hasRoomFor } from './billingPlans'

/** The coaching a client is in now, or null when they have no coach. */
export async function activeCoaching(ctx: QueryCtx, clientId: Id<'users'>): Promise<Doc<'coachings'> | null> {
  return await ctx.db
    .query('coachings')
    .withIndex('by_clientId_and_endedAt', (q) => q.eq('clientId', clientId).eq('endedAt', undefined))
    .unique()
}

/** A coach's current clients, oldest first, `max` at most. */
export async function activeClients(ctx: QueryCtx, coachId: Id<'users'>, max: number): Promise<Doc<'coachings'>[]> {
  return await ctx.db
    .query('coachings')
    .withIndex('by_coachId_and_endedAt', (q) => q.eq('coachId', coachId).eq('endedAt', undefined))
    .take(max)
}

/** More than one coach can look after; past it the list needs pages. */
export const MAX_CLIENTS_SHOWN = 200

/** A coach's current clients in the order the coach gave them, then the new ones, oldest first. */
export async function arrangedClients(ctx: QueryCtx, coachId: Id<'users'>): Promise<Doc<'coachings'>[]> {
  const clients = await activeClients(ctx, coachId, MAX_CLIENTS_SHOWN)
  return clients.sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) || a._creationTime - b._creationTime)
}

/** Whether the coach's billing plan lets them take one more client. */
export async function hasRoomForClient(ctx: QueryCtx, coachId: Id<'users'>): Promise<boolean> {
  const { limits } = BILLING_PLANS[await billingPlanIdOf(ctx, coachId, 'coach')]
  if (limits.activeClients === null) return true
  const clients = await activeClients(ctx, coachId, limits.activeClients)
  return hasRoomFor(limits, 'activeClients', clients.length)
}
