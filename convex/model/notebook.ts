import { ConvexError, v, type Infer } from 'convex/values'
import { internal } from '../_generated/api'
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

/** A deadline: the moment, by the coach's clock, and whether they chose its hour. Without one it is noon. */
export const vDeadline = v.object({ at: v.number(), hasHour: v.boolean() })
export type Deadline = Infer<typeof vDeadline>

export const deadlineOf = ({ dueAt, hasHour }: Doc<'notebookItems'>): Deadline | null =>
  dueAt === undefined ? null : { at: dueAt, hasHour: hasHour ?? false }

const DAY_MS = 24 * 60 * 60 * 1000
/** How far ahead a deadline can be: about three years. */
export const MAX_DAYS_AHEAD = 1095

/** What is saved of a deadline; null takes it away. */
export function deadlineFields(deadline: Deadline | null) {
  // Two days more, as the coach's day may have begun before the server's.
  if (deadline && !(Number.isSafeInteger(deadline.at) && deadline.at > 0 && deadline.at < Date.now() + (MAX_DAYS_AHEAD + 2) * DAY_MS)) {
    throw new ConvexError({ code: 'NOT_A_DEADLINE' })
  }
  return { dueAt: deadline?.at, hasHour: deadline?.hasHour }
}

/**
 * Arranges both notifications about a deadline: a day before and when the note is due. What is past
 * already isn't told. Nothing has to be called off later: `notebook.remind` looks at the note first.
 */
export async function arrangeReminders(ctx: MutationCtx, id: Id<'notebookItems'>, { at: dueAt }: Deadline): Promise<void> {
  for (const [kind, at] of [['noteSoon', dueAt - DAY_MS], ['noteDue', dueAt]] as const) {
    if (at > Date.now()) await ctx.scheduler.runAt(at, internal.notebook.remind, { id, kind, dueAt, at })
  }
}

/** The soonest deadline first, then those without one, the oldest first. */
export const byDeadline = (a: Doc<'notebookItems'>, b: Doc<'notebookItems'>) =>
  (a.dueAt ?? Infinity) === (b.dueAt ?? Infinity) ? a._creationTime - b._creationTime : (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity)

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
