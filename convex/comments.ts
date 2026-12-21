import { ConvexError, v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { mutation, query, type QueryCtx } from './_generated/server'
import { checkComment, commentsOn, MAX_COMMENTS_SHOWN, MAX_REPLIES, repliesTo } from './model/comments'
import { may, requireExercise, requireTraining, trainingClient, type TrainingAction } from './model/trainings'
import { requireUser } from './model/users'

const vMessage = v.object({
  id: v.id('comments'),
  text: v.string(),
  authorName: v.union(v.string(), v.null()),
  /** Whether the signed-in user wrote it, and so may change it. */
  isMine: v.boolean(),
  /** When it was written, in milliseconds. */
  at: v.number(),
})

/** Clients write comments, coaches write replies. */
const actionFor = ({ replyTo }: Pick<Doc<'comments'>, 'replyTo'>): TrainingAction => (replyTo ? 'reply' : 'comment')

/**
 * The comments on an exercise, or on the training itself without one, oldest first, each with its
 * replies. Empty for anyone but the client and their coach.
 */
export const list = query({
  args: { trainingId: v.id('trainings'), exerciseId: v.optional(v.id('exercises')) },
  returns: v.array(vMessage.extend({ replies: v.array(vMessage) })),
  handler: async (ctx, { trainingId, exerciseId }) => {
    const training = await ctx.db.get('trainings', trainingId)
    const access = training && (await trainingClient(ctx, training.clientId))
    if (!access) return []
    const user = await requireUser(ctx)

    const show = async (comment: Doc<'comments'>) => ({
      id: comment._id,
      text: comment.text,
      authorName: (await ctx.db.get('users', comment.authorId))?.name ?? null,
      isMine: comment.authorId === user._id && may(access.viewer, actionFor(comment)),
      at: comment._creationTime,
    })
    const newest = await commentsOn(ctx, trainingId, exerciseId).order('desc').take(MAX_COMMENTS_SHOWN)
    return await Promise.all(
      newest.reverse().map(async (comment) => ({
        ...(await show(comment)),
        replies: await Promise.all((await repliesTo(ctx, comment)).map(show)),
      })),
    )
  },
})

/** Throws unless what the comment is about is still in the plan and the signed-in user may do this to it. */
async function requireSubject(
  ctx: QueryCtx,
  { trainingId, exerciseId }: Pick<Doc<'comments'>, 'trainingId' | 'exerciseId'>,
  action: TrainingAction,
): Promise<void> {
  await requireTraining(ctx, trainingId, action)
  if (exerciseId === undefined) return
  const exercise = await requireExercise(ctx, exerciseId, action)
  if (exercise.trainingId !== trainingId) throw new ConvexError({ code: 'EXERCISE_NOT_FOUND' })
}

async function getComment(ctx: QueryCtx, id: Id<'comments'>): Promise<Doc<'comments'>> {
  const comment = await ctx.db.get('comments', id)
  if (!comment) throw new ConvexError({ code: 'COMMENT_NOT_FOUND' })
  return comment
}

/** The comment or reply, when the signed-in user wrote it and may still change it. */
async function requireOwnComment(ctx: QueryCtx, id: Id<'comments'>): Promise<Doc<'comments'>> {
  const comment = await getComment(ctx, id)
  await requireSubject(ctx, comment, actionFor(comment))
  if (comment.authorId !== (await requireUser(ctx))._id) throw new ConvexError({ code: 'NOT_YOUR_COMMENT' })
  return comment
}

/** Leaves the client's comment on an exercise, or on the training itself without one. */
export const create = mutation({
  args: { trainingId: v.id('trainings'), exerciseId: v.optional(v.id('exercises')), text: v.string() },
  returns: v.id('comments'),
  handler: async (ctx, { trainingId, exerciseId, text }) => {
    await requireSubject(ctx, { trainingId, exerciseId }, 'comment')
    const { _id: authorId } = await requireUser(ctx)
    return await ctx.db.insert('comments', { trainingId, exerciseId, authorId, text: checkComment(text) })
  },
})

/** The coach's answer to a client's comment. */
export const reply = mutation({
  args: { to: v.id('comments'), text: v.string() },
  returns: v.id('comments'),
  handler: async (ctx, { to, text }) => {
    const comment = await getComment(ctx, to)
    await requireSubject(ctx, comment, 'reply')
    if (comment.replyTo) throw new ConvexError({ code: 'NOT_A_COMMENT' })
    if ((await repliesTo(ctx, comment)).length >= MAX_REPLIES) throw new ConvexError({ code: 'TOO_MANY_REPLIES' })
    const { trainingId, exerciseId } = comment
    const { _id: authorId } = await requireUser(ctx)
    return await ctx.db.insert('comments', { trainingId, exerciseId, authorId, replyTo: to, text: checkComment(text) })
  },
})

/** Changes the signed-in user's own comment or reply. */
export const update = mutation({
  args: { id: v.id('comments'), text: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, text }) => {
    await requireOwnComment(ctx, id)
    await ctx.db.patch('comments', id, { text: checkComment(text) })
    return null
  },
})

/** Deletes the signed-in user's own comment or reply for good. The replies to a comment go with it. */
export const remove = mutation({
  args: { id: v.id('comments') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const comment = await requireOwnComment(ctx, id)
    for (const { _id } of await repliesTo(ctx, comment)) await ctx.db.delete('comments', _id)
    await ctx.db.delete('comments', id)
    return null
  },
})
