import { ConvexError, v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { mutation, query, type QueryCtx } from './_generated/server'
import { checkComment, commentsOn, MAX_COMMENTS_SHOWN, MAX_REPLIES, newComments, repliesTo } from './model/comments'
import { whatIs } from './model/ownExercises'
import {
  may,
  requireExercise,
  requireTraining,
  requireTrainingClient,
  trainingClient,
  type TrainingAction,
} from './model/trainings'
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
  returns: v.array(
    vMessage.extend({
      /** Whether the coach has yet to answer it or mark it as read. */
      isNew: v.boolean(),
      replies: v.array(vMessage),
    }),
  ),
  handler: async (ctx, { trainingId, exerciseId }) => {
    const training = await ctx.db.get('trainings', trainingId)
    const access = training?.clientId && (await trainingClient(ctx, training.clientId))
    if (!access) return []
    const user = await requireUser(ctx)

    const show = async (comment: Doc<'comments'>) => ({
      id: comment._id,
      text: comment.text,
      // The coach sees the name they gave the client.
      authorName:
        comment.authorId === access.client._id ? (access.client.name ?? null) : ((await ctx.db.get('users', comment.authorId))?.name ?? null),
      isMine: comment.authorId === user._id && may(access.viewer, actionFor(comment)),
      at: comment._creationTime,
    })
    const newest = await commentsOn(ctx, trainingId, exerciseId).order('desc').take(MAX_COMMENTS_SHOWN)
    return await Promise.all(
      newest.reverse().map(async (comment) => ({
        ...(await show(comment)),
        isNew: comment.newFrom !== undefined,
        replies: await Promise.all((await repliesTo(ctx, comment)).map(show)),
      })),
    )
  },
})

/**
 * A client's comments their coach hasn't answered or marked as read, oldest first, wherever they are:
 * the training may have left the plan. Empty for anyone but the coach.
 */
export const fresh = query({
  args: { clientId: v.string() },
  returns: v.array(
    v.object({
      id: v.id('comments'),
      text: v.string(),
      authorName: v.union(v.string(), v.null()),
      at: v.number(),
      training: v.string(),
      /** Null when it is about the whole training, or the exercise can't be named any more. */
      exercise: v.union(v.string(), v.null()),
      /** Only while what it is about is still in the plan, where the client would see it. */
      canReply: v.boolean(),
    }),
  ),
  handler: async (ctx, args) => {
    const clientId = ctx.db.normalizeId('users', args.clientId)
    const access = clientId && (await trainingClient(ctx, clientId))
    if (!access || access.viewer !== 'coach') return []
    const { _id: coachId } = await requireUser(ctx)
    return await Promise.all(
      (await newComments(ctx, access.client._id)).map(async ({ _id, _creationTime, text, trainingId, exerciseId }) => {
        const training = await ctx.db.get('trainings', trainingId)
        const program = training?.programId && (await ctx.db.get('programs', training.programId))
        const exercise = exerciseId ? await ctx.db.get('exercises', exerciseId) : null
        return {
          id: _id,
          text,
          authorName: access.client.name ?? null,
          at: _creationTime,
          training: training?.name ?? '',
          exercise: (exercise && (await whatIs(ctx, exercise, coachId)).name) || null,
          canReply:
            training?.endedAt === undefined &&
            exercise?.endedAt === undefined &&
            (!program || program.state === 'active'),
        }
      }),
    )
  },
})

/** The coach has read a client's comment, and has nothing to add. */
export const markRead = mutation({
  args: { id: v.id('comments') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const comment = await getComment(ctx, id)
    if (comment.newFrom === undefined) return null
    await requireTrainingClient(ctx, comment.newFrom, 'reply')
    await ctx.db.patch('comments', id, { newFrom: undefined })
    return null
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
    // Only the client may comment, so what they write is new from them.
    const { _id: authorId } = await requireUser(ctx)
    return await ctx.db.insert('comments', { trainingId, exerciseId, authorId, text: checkComment(text), newFrom: authorId })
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
    if (comment.newFrom) await ctx.db.patch('comments', to, { newFrom: undefined })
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
