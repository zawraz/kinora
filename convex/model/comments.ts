import { ConvexError } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { checkText } from './trainings'

/** The newest comments on one exercise or training that a screen shows. */
export const MAX_COMMENTS_SHOWN = 50
/** How far a client's earlier comments are counted. */
export const MAX_EARLIER_COUNTED = 200
export const MAX_REPLIES = 20
export const MAX_COMMENT = 1000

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

/** What a client wrote that their coach hasn't replied to or marked as read, oldest first. */
export async function newComments(ctx: QueryCtx, clientId: Id<'users'>): Promise<Doc<'comments'>[]> {
  return await ctx.db
    .query('comments')
    .withIndex('by_newFrom', (q) => q.eq('newFrom', clientId))
    .take(MAX_COMMENTS_SHOWN)
}

/** What a client wrote that their coach has replied to or marked as read, newest first. */
export const earlierComments = (ctx: QueryCtx, clientId: Id<'users'>) =>
  ctx.db
    .query('comments')
    // Only clients write comments, and only about their own trainings.
    .withIndex('by_authorId_and_replyTo_and_newFrom', (q) =>
      q.eq('authorId', clientId).eq('replyTo', undefined).eq('newFrom', undefined),
    )
    .order('desc')

export function checkComment(text: string): string {
  const trimmed = checkText(text, MAX_COMMENT)
  if (!trimmed) throw new ConvexError({ code: 'COMMENT_EMPTY' })
  return trimmed
}
