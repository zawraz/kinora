import { ConvexError } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { checkText } from './trainings'

/** The newest comments on one exercise or training that a screen shows, the oldest new ones of a client, and how far the navigation counts those. */
export const MAX_COMMENTS_SHOWN = 50
/**
 * How far a client's current remarks, new remarks, settled remarks and earlier comments are counted,
 * each on their own. Each is read one further, which tells that there are more.
 */
export const MAX_REMARKS_COUNTED = 200
/** How far a client's card counts their new and their current remarks: it is read for every client at once. */
export const MAX_CARD_REMARKS = 20
/** How much of a remark a client's card is sent, in characters; it shows three lines of it. */
export const MAX_CARD_TEXT = 240
export const MAX_REPLIES = 20
export const MAX_COMMENT = 1000

/*
 * A remark is anything a client wrote: about an exercise, a training or nothing in particular. It is
 * - settled, with `settledAt`, only once the coach or the client has marked it so, until either makes it current again;
 * - current until then, whether or not it was answered or read;
 * - new, with `newFrom`, until the coach replies, marks it as read or either of them settles it. One settled
 *   while new keeps that in `wasNew`, for when it is made current again.
 */

export const isNew = ({ newFrom }: Doc<'comments'>) => newFrom !== undefined

/** A client's current remarks, the new ones too, the latest written first. */
export const currentRemarks = (ctx: QueryCtx, clientId: Id<'users'>) =>
  ctx.db
    .query('comments')
    // Only clients write comments, and only their own.
    .withIndex('by_authorId_and_replyTo_and_settledAt', (q) =>
      q.eq('authorId', clientId).eq('replyTo', undefined).eq('settledAt', undefined),
    )
    .order('desc')

/** A client's settled remarks, the last settled first. */
export const settledRemarks = (ctx: QueryCtx, clientId: Id<'users'>) =>
  ctx.db
    .query('comments')
    .withIndex('by_authorId_and_replyTo_and_settledAt', (q) =>
      q.eq('authorId', clientId).eq('replyTo', undefined).gt('settledAt', undefined),
    )
    .order('desc')

/** A client's new remarks, the general ones too. */
export const newRemarks = (ctx: QueryCtx, clientId: Id<'users'>) =>
  ctx.db.query('comments').withIndex('by_newFrom', (q) => q.eq('newFrom', clientId))

/**
 * How many remarks or comments there are, up to one past `max`, which tells that there are more.
 * `remarkCount` in `src/lib/remarks.ts` writes it.
 */
export const countRemarks = async (
  remarks: ReturnType<typeof newRemarks | typeof currentRemarks>,
  max = MAX_REMARKS_COUNTED,
) => (await remarks.take(max + 1)).length

/**
 * What a client's card says of their remarks: how many are new and current, each up to one past
 * `MAX_CARD_REMARKS`, and the start of the newest new one, on one line.
 */
export async function cardRemarks(ctx: QueryCtx, clientId: Id<'users'>) {
  const fresh = await newRemarks(ctx, clientId).order('desc').take(MAX_CARD_REMARKS + 1)
  const current = await countRemarks(currentRemarks(ctx, clientId), MAX_CARD_REMARKS)
  return { new: fresh.length, current, newest: fresh[0] ? startOf(fresh[0].text) : null }
}

function startOf(text: string): string {
  // By code points, so that no emoji is cut in half.
  const characters = Array.from(text.replace(/\s+/g, ' ').trim())
  if (characters.length <= MAX_CARD_TEXT) return characters.join('')
  return `${characters.slice(0, MAX_CARD_TEXT).join('').trimEnd()}…`
}

/** The comments on an exercise, or on the training itself without one. Replies are not among them. */
export const commentsOn = (ctx: QueryCtx, trainingId: Id<'trainings'>, exerciseId?: Id<'exercises'>) =>
  ctx.db
    .query('comments')
    .withIndex('by_trainingId_and_exerciseId_and_replyTo', (q) =>
      q.eq('trainingId', trainingId).eq('exerciseId', exerciseId).eq('replyTo', undefined),
    )

export async function hasComments(ctx: QueryCtx, trainingId: Id<'trainings'>, exerciseId?: Id<'exercises'>) {
  return (await commentsOn(ctx, trainingId, exerciseId).first()) !== null
}

/** The replies to a comment, oldest first; a reply has none. */
export async function repliesTo(ctx: QueryCtx, comment: Doc<'comments'>): Promise<Doc<'comments'>[]> {
  const { _id, trainingId, exerciseId } = comment
  return await ctx.db
    .query('comments')
    .withIndex('by_trainingId_and_exerciseId_and_replyTo', (q) =>
      q.eq('trainingId', trainingId).eq('exerciseId', exerciseId).eq('replyTo', _id),
    )
    .take(MAX_REPLIES)
}

/** What a client wrote about their trainings and exercises that is still new, oldest first. */
export const newComments = (ctx: QueryCtx, clientId: Id<'users'>) =>
  ctx.db
    .query('comments')
    .withIndex('by_newFrom_and_clientId', (q) => q.eq('newFrom', clientId).eq('clientId', undefined))

/** What a client wrote about their trainings and exercises that is no longer new, newest first. */
export const earlierComments = (ctx: QueryCtx, clientId: Id<'users'>) =>
  ctx.db
    .query('comments')
    .withIndex('by_authorId_and_replyTo_and_newFrom_and_clientId', (q) =>
      q.eq('authorId', clientId).eq('replyTo', undefined).eq('newFrom', undefined).eq('clientId', undefined),
    )
    .order('desc')

export function checkComment(text: string): string {
  const trimmed = checkText(text, MAX_COMMENT)
  if (!trimmed) throw new ConvexError({ code: 'COMMENT_EMPTY' })
  return trimmed
}
