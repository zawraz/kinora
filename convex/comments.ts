import { paginationOptsValidator, paginationResultValidator } from 'convex/server'
import { ConvexError, v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { mutation, query, type QueryCtx } from './_generated/server'
import {
  checkComment,
  commentsOn,
  earlierComments,
  MAX_COMMENTS_SHOWN,
  MAX_EARLIER_COUNTED,
  MAX_REPLIES,
  newComments,
  repliesTo,
} from './model/comments'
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

/** What a comment is about, for a list of comments from anywhere in a client's trainings. */
const vSubject = v.object({
  training: v.string(),
  /** Null when it is about the whole training, or the exercise can't be named any more. */
  exercise: v.union(v.string(), v.null()),
})

/** Clients write comments, coaches write replies. */
const actionFor = ({ replyTo }: Pick<Doc<'comments'>, 'replyTo'>): TrainingAction => (replyTo ? 'reply' : 'comment')

type Access = NonNullable<Awaited<ReturnType<typeof trainingClient>>>

/** A comment or a reply as the signed-in user, who may see this client's trainings, reads it. */
async function show(ctx: QueryCtx, { client, viewer }: Access, userId: Id<'users'>, comment: Doc<'comments'>) {
  return {
    id: comment._id,
    text: comment.text,
    // The coach sees the name they gave the client.
    authorName:
      comment.authorId === client._id ? (client.name ?? null) : ((await ctx.db.get('users', comment.authorId))?.name ?? null),
    isMine: comment.authorId === userId && may(viewer, actionFor(comment)),
    at: comment._creationTime,
  }
}

/** The client, when the signed-in user is their current coach; null for anyone else, the client too. */
async function clientOfCoach(ctx: QueryCtx, id: string): Promise<Access | null> {
  const clientId = ctx.db.normalizeId('users', id)
  const access = clientId && (await trainingClient(ctx, clientId))
  return access?.viewer === 'coach' ? access : null
}

/** What a comment is about, and whether that is still in the plan, where the client would see an answer. */
async function subjectOf(ctx: QueryCtx, { trainingId, exerciseId }: Doc<'comments'>, coachId: Id<'users'>) {
  const training = await ctx.db.get('trainings', trainingId)
  const program = training?.programId && (await ctx.db.get('programs', training.programId))
  const exercise = exerciseId ? await ctx.db.get('exercises', exerciseId) : null
  return {
    subject: {
      training: training?.name ?? '',
      exercise: (exercise && (await whatIs(ctx, exercise, coachId)).name) || null,
    },
    isInPlan:
      training?.endedAt === undefined && exercise?.endedAt === undefined && (!program || program.state === 'active'),
  }
}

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
    const { _id: userId } = await requireUser(ctx)
    const message = (comment: Doc<'comments'>) => show(ctx, access, userId, comment)
    const newest = await commentsOn(ctx, trainingId, exerciseId).order('desc').take(MAX_COMMENTS_SHOWN)
    return await Promise.all(
      newest.reverse().map(async (comment) => ({
        ...(await message(comment)),
        isNew: comment.newFrom !== undefined,
        replies: await Promise.all((await repliesTo(ctx, comment)).map(message)),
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
    vMessage.omit('isMine').extend({
      ...vSubject.fields,
      /** Only while what it is about is still in the plan, where the client would see it. */
      canReply: v.boolean(),
    }),
  ),
  handler: async (ctx, args) => {
    const access = await clientOfCoach(ctx, args.clientId)
    if (!access) return []
    const { _id: coachId } = await requireUser(ctx)
    return await Promise.all(
      (await newComments(ctx, access.client._id)).map(async (comment) => {
        const { isMine: _, ...message } = await show(ctx, access, coachId, comment)
        const { subject, isInPlan } = await subjectOf(ctx, comment, coachId)
        return { ...message, ...subject, canReply: isInPlan }
      }),
    )
  },
})

/**
 * A client's comments their coach has answered or marked as read, newest first, with the replies,
 * wherever they are. Empty for anyone but the coach.
 */
export const earlier = query({
  args: { clientId: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    vMessage.extend({
      ...vSubject.fields,
      replies: v.array(vMessage),
      /** Whether the coach may still change their replies: only while what it is about is in the plan. */
      canChange: v.boolean(),
    }),
  ),
  handler: async (ctx, { clientId, paginationOpts }) => {
    const access = await clientOfCoach(ctx, clientId)
    if (!access) return { page: [], isDone: true, continueCursor: '' }
    const { _id: coachId } = await requireUser(ctx)
    const { page, ...rest } = await earlierComments(ctx, access.client._id).paginate(paginationOpts)
    return {
      ...rest,
      page: await Promise.all(
        page.map(async (comment) => {
          const { subject, isInPlan } = await subjectOf(ctx, comment, coachId)
          const replies = await repliesTo(ctx, comment)
          return {
            ...(await show(ctx, access, coachId, comment)),
            ...subject,
            canChange: isInPlan,
            replies: await Promise.all(replies.map((reply) => show(ctx, access, coachId, reply))),
          }
        }),
      ),
    }
  },
})

/** How many of those there are, up to `MAX_EARLIER_COUNTED`. None for anyone but the coach. */
export const earlierCount = query({
  args: { clientId: v.string() },
  returns: v.number(),
  handler: async (ctx, { clientId }) => {
    const access = await clientOfCoach(ctx, clientId)
    if (!access) return 0
    return (await earlierComments(ctx, access.client._id).take(MAX_EARLIER_COUNTED)).length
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
