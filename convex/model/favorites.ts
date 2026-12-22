import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'

/** The coach's mark on an exercise; null when it isn't a favorite. */
export async function favoriteOf(
  ctx: QueryCtx,
  coachId: Id<'users'>,
  exerciseId: Doc<'favorites'>['exerciseId'],
): Promise<Doc<'favorites'> | null> {
  return await ctx.db
    .query('favorites')
    .withIndex('by_coachId_and_exerciseId', (q) => q.eq('coachId', coachId).eq('exerciseId', exerciseId))
    .unique()
}
