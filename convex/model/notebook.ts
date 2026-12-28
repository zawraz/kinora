import { ConvexError } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { MutationCtx, QueryCtx } from '../_generated/server'
import { checkText } from './trainings'
import { requireCoach } from './users'

/** The longest one thing to do. */
export const MAX_ITEM = 120
/** How many things to do a notebook can hold at once. Ticked ones don't count. */
export const MAX_OPEN_ITEMS = 50
/** How many ticked ones are shown, the last ticked; clearing deletes the older ones too. */
export const MAX_SHOWN_TICKED = 50
/** How many ticked ones one transaction deletes. */
export const CLEARED_AT_ONCE = 500

/** A coach's open items, the oldest first. */
export const openItems = (ctx: QueryCtx, coachId: Id<'users'>) =>
  ctx.db
    .query('notebookItems')
    .withIndex('by_coachId_and_tickedAt', (q) => q.eq('coachId', coachId).eq('tickedAt', undefined))

/** A coach's ticked items, the last ticked first. */
export const tickedItems = (ctx: QueryCtx, coachId: Id<'users'>) =>
  ctx.db
    .query('notebookItems')
    .withIndex('by_coachId_and_tickedAt', (q) => q.eq('coachId', coachId).gt('tickedAt', undefined))
    .order('desc')

/** The item, when it is the signed-in coach's own. Anyone else's is as if there were none. */
export async function requireItem(ctx: QueryCtx, id: Id<'notebookItems'>): Promise<Doc<'notebookItems'>> {
  const { _id: coachId } = await requireCoach(ctx)
  const item = await ctx.db.get('notebookItems', id)
  if (item?.coachId !== coachId) throw new ConvexError({ code: 'ITEM_NOT_FOUND' })
  return item
}

/** Throws when the notebook has as many open items as it can. */
export async function requireRoomForItem(ctx: QueryCtx, coachId: Id<'users'>): Promise<void> {
  const open = await openItems(ctx, coachId).take(MAX_OPEN_ITEMS)
  if (open.length >= MAX_OPEN_ITEMS) throw new ConvexError({ code: 'TOO_MANY_ITEMS' })
}

export function checkItem(text: string): string {
  const trimmed = checkText(text, MAX_ITEM)
  if (!trimmed) throw new ConvexError({ code: 'ITEM_EMPTY' })
  return trimmed
}

/** Deletes a batch of the items ticked by `upTo`, and says whether there may be more. */
export async function deleteTicked(ctx: MutationCtx, coachId: Id<'users'>, upTo: number): Promise<boolean> {
  const batch = await ctx.db
    .query('notebookItems')
    .withIndex('by_coachId_and_tickedAt', (q) => q.eq('coachId', coachId).gt('tickedAt', 0).lte('tickedAt', upTo))
    .take(CLEARED_AT_ONCE)
  for (const { _id } of batch) await ctx.db.delete('notebookItems', _id)
  return batch.length === CLEARED_AT_ONCE
}
