import { ConvexError } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { checkText, requireTrainingClient } from './trainings'

export const MAX_GOAL = 80
/** How many current goals a client can have at once. Reached ones have no limit. */
export const MAX_GOALS = 20

/** A client's current goals, the newest first. */
export const currentGoals = (ctx: QueryCtx, clientId: Id<'users'>) =>
  ctx.db
    .query('goals')
    .withIndex('by_clientId_and_reachedAt', (q) => q.eq('clientId', clientId).eq('reachedAt', undefined))
    .order('desc')

/** The goals a client has reached, the last reached first. */
export const reachedGoals = (ctx: QueryCtx, clientId: Id<'users'>) =>
  ctx.db
    .query('goals')
    .withIndex('by_clientId_and_reachedAt', (q) => q.eq('clientId', clientId).gt('reachedAt', undefined))
    .order('desc')

/** The goal, when the signed-in user may change it. */
export async function requireGoal(ctx: QueryCtx, id: Id<'goals'>): Promise<Doc<'goals'>> {
  const goal = await ctx.db.get('goals', id)
  if (!goal) throw new ConvexError({ code: 'GOAL_NOT_FOUND' })
  await requireTrainingClient(ctx, goal.clientId, 'changeGoals')
  return goal
}

/** Throws when the client has as many current goals as they can. */
export async function requireRoomForGoal(ctx: QueryCtx, clientId: Id<'users'>): Promise<void> {
  const current = await currentGoals(ctx, clientId).take(MAX_GOALS)
  if (current.length >= MAX_GOALS) throw new ConvexError({ code: 'TOO_MANY_GOALS' })
}

export function checkGoal(text: string): string {
  const trimmed = checkText(text, MAX_GOAL)
  if (!trimmed) throw new ConvexError({ code: 'GOAL_EMPTY' })
  return trimmed
}
