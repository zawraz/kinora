import { paginationOptsValidator, paginationResultValidator } from 'convex/server'
import { ConvexError, v } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { mutation, query, type QueryCtx } from './_generated/server'
import { activeCoaching } from './model/coachings'
import {
  checkComment,
  commentsOn,
  countRemarks,
  currentRemarks,
  earlierComments,
  isNew,
  MAX_COMMENTS_SHOWN,
  MAX_REPLIES,
  newComments,
  newRemarks,
  repliesTo,
  settledRemarks,
} from './model/comments'
import { notify } from './model/notifications'
import { whatIs } from './model/ownExercises'
import {
  canSeeTraining,
  clientOf,
  clientOfCoach,
  may,
  requireExercise,
  requireTraining,
  requireTrainingClient,
  trainingClient,
  type ClientAccess,
  type TrainingAction,
} from './model/trainings'
import { authorOf, currentUser, firstNameOf, requireUser, vAuthorGone } from './model/users'

const vMessage = v.object({
  id: v.id('comments'),
  text: v.string(),
  authorName: v.union(v.string(), v.null()),
  ...vAuthorGone,
  /** Whether the signed-in user wrote it, and so may change it. */
  isMine: v.boolean(),
  /** When it was written, in milliseconds. */
  at: v.number(),
})

/** What a comment is about, for a list of comments from anywhere in a client's trainings. */
const vSubject = v.object({
  /** Null when it is general. */
  training: v.union(v.string(), v.null()),
  /** Null when it is about the whole training, or the exercise can't be named any more. */
  exercise: v.union(v.string(), v.null()),
})

/** A remark on the page that has all of them. */
const vRemark = vMessage.extend({
  ...vSubject.fields,
  /** Whether the coach has yet to answer it or mark it as read. */
  isNew: v.boolean(),
  /** Whether it can still be answered and changed: only while what it is about is in the plan. A general one always can. */
  canWrite: v.boolean(),
  replies: v.array(vMessage),
})

/** Clients write comments, coaches write replies. */
const actionFor = ({ replyTo }: Pick<Doc<'comments'>, 'replyTo'>): TrainingAction => (replyTo ? 'reply' : 'comment')

/** A comment or a reply as the signed-in user, who may see this client's trainings, reads it. */
async function show(ctx: QueryCtx, { client, viewer }: ClientAccess, userId: Id<'users'>, comment: Doc<'comments'>) {
  // The coach sees the name they gave the client.
  const { name: authorName, isAuthorGone } =
    comment.authorId === client._id ? { name: client.name ?? null } : await authorOf(ctx, comment.authorId)
  return {
    id: comment._id,
    text: comment.text,
    authorName,
    isAuthorGone,
    isMine: comment.authorId === userId && may(viewer, actionFor(comment)),
    at: comment._creationTime,
  }
}

/** What a comment is about, and whether that is still in the plan, where the client would see an answer. */
async function subjectOf(ctx: QueryCtx, { trainingId, exerciseId }: Doc<'comments'>, coachId: Id<'users'> | undefined) {
  if (!trainingId) return { subject: { training: null, exercise: null }, isInPlan: true }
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
        isNew: isNew(comment),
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
      (await newComments(ctx, access.client._id).take(MAX_COMMENTS_SHOWN)).map(async (comment) => {
        const { isMine: _, ...message } = await show(ctx, access, coachId, comment)
        const { subject, isInPlan } = await subjectOf(ctx, comment, coachId)
        return { ...message, ...subject, canReply: isInPlan }
      }),
    )
  },
})

/** How many of a client's messages are new to their coach, the general ones too, for the navigation: up to one past `MAX_COMMENTS_SHOWN`. */
export const freshCount = query({
  args: { clientId: v.string() },
  returns: v.number(),
  handler: async (ctx, { clientId }) => {
    const access = await clientOfCoach(ctx, clientId)
    if (!access) return 0
    return await countRemarks(newRemarks(ctx, access.client._id), MAX_COMMENTS_SHOWN)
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

/** How many of those there are, up to one past `MAX_REMARKS_COUNTED`. None for anyone but the coach. */
export const earlierCount = query({
  args: { clientId: v.string() },
  returns: v.number(),
  handler: async (ctx, { clientId }) => {
    const access = await clientOfCoach(ctx, clientId)
    if (!access) return 0
    return await countRemarks(earlierComments(ctx, access.client._id))
  },
})

/** A client's remarks with what they are about and the replies, as the signed-in user reads them. */
async function showRemarks(ctx: QueryCtx, access: ClientAccess, remarks: Doc<'comments'>[]) {
  const { _id: userId } = await requireUser(ctx)
  const coachId = (await activeCoaching(ctx, access.client._id))?.coachId
  return await Promise.all(
    remarks.map(async (remark) => {
      const { subject, isInPlan } = await subjectOf(ctx, remark, coachId)
      const replies = await repliesTo(ctx, remark)
      return {
        ...(await show(ctx, access, userId, remark)),
        ...subject,
        isNew: isNew(remark),
        canWrite: isInPlan,
        replies: await Promise.all(replies.map((reply) => show(ctx, access, userId, reply))),
      }
    }),
  )
}

const remarksArgs = { clientId: v.string(), paginationOpts: paginationOptsValidator }

/**
 * A client's current remarks, the latest written first. Empty for anyone but them and their current
 * coach. See `convex/model/comments.ts` for what is current.
 */
export const current = query({
  args: remarksArgs,
  returns: paginationResultValidator(vRemark),
  handler: async (ctx, { clientId, paginationOpts }) => {
    const access = await clientOf(ctx, clientId)
    if (!access) return { page: [], isDone: true, continueCursor: '' }
    const { page, ...rest } = await currentRemarks(ctx, access.client._id).paginate(paginationOpts)
    return { ...rest, page: await showRemarks(ctx, access, page) }
  },
})

/** A client's settled remarks, the last settled first. Empty for the same people. */
export const settled = query({
  args: remarksArgs,
  returns: paginationResultValidator(vRemark),
  handler: async (ctx, { clientId, paginationOpts }) => {
    const access = await clientOf(ctx, clientId)
    if (!access) return { page: [], isDone: true, continueCursor: '' }
    const { page, ...rest } = await settledRemarks(ctx, access.client._id).paginate(paginationOpts)
    return { ...rest, page: await showRemarks(ctx, access, page) }
  },
})

/**
 * Whose remarks they are, and how many, each number up to one past `MAX_REMARKS_COUNTED`. Null for anyone but
 * the client and their current coach.
 */
export const remarksOf = query({
  args: { clientId: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      name: v.union(v.string(), v.null()),
      firstName: v.union(v.string(), v.null()),
      current: v.number(),
      settled: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const access = await clientOf(ctx, args.clientId)
    if (!access) return null
    const { _id: clientId, name } = access.client
    return {
      name: name ?? null,
      // As the coach sees it, so not the one in the client's Google account.
      firstName: firstNameOf({ name }),
      current: await countRemarks(currentRemarks(ctx, clientId)),
      settled: await countRemarks(settledRemarks(ctx, clientId)),
    }
  },
})

/** For the way in to a client's remarks: how many are new to the coach, and how many current. */
export const currentCount = query({
  args: { clientId: v.string() },
  returns: v.object({ new: v.number(), current: v.number() }),
  handler: async (ctx, args) => {
    const access = await clientOf(ctx, args.clientId)
    if (!access) return { new: 0, current: 0 }
    const clientId = access.client._id
    return {
      new: await countRemarks(newRemarks(ctx, clientId)),
      current: await countRemarks(currentRemarks(ctx, clientId)),
    }
  },
})

/**
 * Where the signed-in client has their comment on the screen, for a notification about an answer to it.
 * Null when that is only among all of their remarks: it is a general one, or what it is about has left
 * the plan. `step` is the week of the training, when each has its own.
 */
export const placeOf = query({
  args: { id: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      trainingId: v.id('trainings'),
      exerciseId: v.union(v.id('exercises'), v.null()),
      step: v.union(v.string(), v.null()),
    }),
  ),
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId('comments', args.id)
    const comment = id && (await ctx.db.get('comments', id))
    const user = await currentUser(ctx)
    if (!comment?.trainingId || !user || comment.authorId !== user._id) return null
    const training = await ctx.db.get('trainings', comment.trainingId)
    if (!training || !(await subjectOf(ctx, comment, undefined)).isInPlan) return null
    return { trainingId: training._id, exerciseId: comment.exerciseId ?? null, step: training.microcycle ?? null }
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

/** The coach or the client is done with a remark, whether or not what it is about is still in the plan. */
export const settle = mutation({
  args: { id: v.id('comments') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const comment = await getComment(ctx, id)
    if (comment.replyTo) throw new ConvexError({ code: 'NOT_A_COMMENT' })
    // Only clients write comments, and only their own.
    await requireTrainingClient(ctx, comment.authorId, 'settle')
    if (comment.settledAt !== undefined) return null
    await ctx.db.patch('comments', id, {
      settledAt: Date.now(),
      newFrom: undefined,
      wasNew: isNew(comment) ? true : undefined,
    })
    return null
  },
})

/** Takes the settling back, whoever settled it. The remark is new to the coach again if it was then. */
export const makeCurrent = mutation({
  args: { id: v.id('comments') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const comment = await getComment(ctx, id)
    if (comment.replyTo) throw new ConvexError({ code: 'NOT_A_COMMENT' })
    await requireTrainingClient(ctx, comment.authorId, 'settle')
    if (comment.settledAt === undefined) return null
    await ctx.db.patch('comments', id, {
      settledAt: undefined,
      newFrom: comment.wasNew ? comment.authorId : undefined,
      wasNew: undefined,
    })
    return null
  },
})

/** Whether the signed-in user is the client whose training it is about, or who wrote it about none, or their coach. */
async function canSee(ctx: QueryCtx, { trainingId, clientId }: Doc<'comments'>): Promise<boolean> {
  if (!trainingId) return !!clientId && (await trainingClient(ctx, clientId)) !== null
  const training = await ctx.db.get('trainings', trainingId)
  return !!training && (await canSeeTraining(ctx, training))
}

type Subject = Pick<Doc<'comments'>, 'trainingId' | 'exerciseId' | 'clientId'>

/**
 * Throws unless what the comment is about is still in the plan and the signed-in user may do this to
 * it. A general one has only its client to check.
 */
async function requireSubject(
  ctx: QueryCtx,
  { trainingId, exerciseId, clientId }: Subject,
  action: TrainingAction,
): Promise<void> {
  if (!trainingId) {
    if (!clientId || exerciseId) throw new ConvexError({ code: 'TRAINING_NOT_FOUND' })
    await requireTrainingClient(ctx, clientId, action)
    return
  }
  await requireTraining(ctx, trainingId, action)
  if (exerciseId === undefined) return
  const exercise = await requireExercise(ctx, exerciseId, action)
  if (exercise.trainingId !== trainingId) throw new ConvexError({ code: 'EXERCISE_NOT_FOUND' })
}

/** The comment or reply, when the signed-in user may see it. Someone else's is like none at all. */
async function getComment(ctx: QueryCtx, id: Id<'comments'>): Promise<Doc<'comments'>> {
  const comment = await ctx.db.get('comments', id)
  if (!comment || !(await canSee(ctx, comment))) throw new ConvexError({ code: 'COMMENT_NOT_FOUND' })
  return comment
}

/** The comment or reply, when the signed-in user wrote it and may still change it. */
async function requireOwnComment(ctx: QueryCtx, id: Id<'comments'>): Promise<Doc<'comments'>> {
  const comment = await getComment(ctx, id)
  await requireSubject(ctx, comment, actionFor(comment))
  if (comment.authorId !== (await requireUser(ctx))._id) throw new ConvexError({ code: 'NOT_YOUR_COMMENT' })
  return comment
}

/** Leaves the client's comment on an exercise, on the training itself without one, or a general one without either. */
export const create = mutation({
  args: { trainingId: v.optional(v.id('trainings')), exerciseId: v.optional(v.id('exercises')), text: v.string() },
  returns: v.id('comments'),
  handler: async (ctx, { trainingId, exerciseId, text }) => {
    const subject = { trainingId, exerciseId, clientId: trainingId ? undefined : (await requireUser(ctx))._id }
    await requireSubject(ctx, subject, 'comment')
    // Only the client may comment, so what they write is new from them.
    const { _id: authorId } = await requireUser(ctx)
    return await ctx.db.insert('comments', { ...subject, authorId, text: checkComment(text), newFrom: authorId })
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
    const { trainingId, exerciseId, clientId } = comment
    const { _id: authorId } = await requireUser(ctx)
    if (isNew(comment) || comment.wasNew) await ctx.db.patch('comments', to, { newFrom: undefined, wasNew: undefined })
    const id = await ctx.db.insert('comments', {
      trainingId,
      exerciseId,
      clientId,
      authorId,
      replyTo: to,
      text: checkComment(text),
    })
    // Only clients write comments. The app finds the place of this one with `placeOf`.
    await notify(ctx, comment.authorId, 'reply', `/comments/${to}`)
    return id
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
