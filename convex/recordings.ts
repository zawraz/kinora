import { ConvexError, v } from 'convex/values'
import { internal } from './_generated/api'
import type { Doc, Id } from './_generated/dataModel'
import { internalMutation, mutation, query, type QueryCtx } from './_generated/server'
import { activeCoaching } from './model/coachings'
import { checkComment, MAX_COMMENT } from './model/comments'
import { whatIs } from './model/ownExercises'
import { followedPlan } from './model/programs'
import {
  addRecording,
  deleteRecording,
  deleteUnusedFile,
  exerciseToFilm,
  hasRoomForAll,
  isExpired,
  isFileUsed,
  lineOf,
  MAX_RECORDING_SIZE,
  RECORDING_KEPT_MS,
  recordingPlaceFinder,
  recordingPlaces,
  recordingsOf,
  recordingUntil,
  recordingWith,
  storedRecordings,
  UNUSED_FILE_KEPT_MS,
} from './model/recordings'
import { checkText, requireTrainingClient, trainingClient, type ClientAccess } from './model/trainings'
import { authorOf, requireUser, vAuthorGone } from './model/users'

const vText = v.union(v.string(), v.null())

const vRecording = v.object({
  id: v.id('recordings'),
  /** When it was sent, and when it is deleted, in milliseconds. */
  at: v.number(),
  until: v.number(),
  /** Null when the client's browser couldn't tell. */
  seconds: v.union(v.number(), v.null()),
  /** Where to play it from. Anyone who has the address can, so it is only for the client and their coach. */
  url: vText,
  /** Whether no coach has played it yet. Only the coach is told. */
  isNew: v.boolean(),
  question: vText,
  answer: v.union(
    v.null(),
    v.object({
      text: v.string(),
      authorName: vText,
      ...vAuthorGone,
      /** Whether the signed-in user wrote it, and so may change it. */
      isMine: v.boolean(),
      at: v.number(),
    }),
  ),
})

/**
 * The recordings of an exercise, newest first, with those from the plans it was copied from. Null for
 * anyone but the client and their current coach.
 */
export const ofExercise = query({
  args: { exerciseId: v.id('exercises') },
  returns: v.union(
    v.null(),
    v.object({
      /** As the signed-in user sees them. */
      clientName: vText,
      recordings: v.array(vRecording),
      /** Those the client can have at a time, of all exercises together; null when they have no coach to send any to. */
      places: v.union(
        v.null(),
        v.object({
          used: v.number(),
          limit: v.union(v.number(), v.null()),
          isFull: v.boolean(),
          /** Whether another billing plan has more. Only the coach is told. */
          canUpgrade: v.boolean(),
          /** Whether the recordings of all clients together leave no room for another. Only the client is told. */
          isStorageFull: v.boolean(),
        }),
      ),
      /** Whether the exercise left the plan so long ago that nothing can be sent. Only the client is told. */
      isGone: v.boolean(),
      /** Whether this very exercise is in the plan the client follows, where it can be opened. False only for the client. */
      isInPlan: v.boolean(),
      /**
       * The client's recordings of other exercises, only for them: those of exercises that have left the
       * plan, which have no other place, and all once they can't send any, to make room or without a coach.
       */
      elsewhere: v.array(
        vRecording.extend({
          exercise: v.object({
            name: v.string(),
            missing: v.optional(v.union(v.literal('deleted'), v.literal('private'))),
          }),
        }),
      ),
    }),
  ),
  handler: async (ctx, { exerciseId }) => {
    const exercise = await ctx.db.get('exercises', exerciseId)
    const training = exercise && (await ctx.db.get('trainings', exercise.trainingId))
    const access = training?.clientId && (await trainingClient(ctx, training.clientId))
    if (!exercise || !access) return null
    const { client, viewer } = access
    const { _id: userId } = await requireUser(ctx)
    const lineId = lineOf(exercise)
    const places = await recordingPlaces(ctx, client._id)
    const others = viewer === 'client' ? await otherRecordings(ctx, client._id, lineId, !places || places.isFull) : []
    const coachId = (await activeCoaching(ctx, client._id))?.coachId
    const filmed = viewer === 'client' ? await exerciseToFilm(ctx, client._id, exerciseId) : null
    return {
      clientName: client.name ?? null,
      recordings: await Promise.all(
        (await recordingsOf(ctx, client._id, lineId)).map((recording) => show(ctx, access, userId, recording)),
      ),
      places: places && {
        ...places,
        canUpgrade: viewer === 'coach' && places.canUpgrade,
        isStorageFull: viewer === 'client' && !(await hasRoomForAll(ctx)),
      },
      isGone: filmed?.exercise === null,
      isInPlan: filmed?.isInPlan ?? true,
      elsewhere: await Promise.all(
        others.map(async (recording) => {
          const about = await ctx.db.get('exercises', recording.exerciseId)
          const what = about ? await whatIs(ctx, about, coachId) : { name: '', missing: 'deleted' as const }
          return {
            ...(await show(ctx, access, userId, recording)),
            exercise: { name: what.name, missing: what.missing },
          }
        }),
      ),
    }
  },
})

/** The client's recordings of other exercises: all, or those whose exercise can't be opened in the plan any more. */
async function otherRecordings(ctx: QueryCtx, clientId: Id<'users'>, lineId: Id<'exercises'>, isAll: boolean) {
  const others = (await storedRecordings(ctx, clientId)).filter((recording) => recording.lineId !== lineId)
  if (isAll || others.length === 0) return others
  const find = recordingPlaceFinder(ctx, await followedPlan(ctx, clientId))
  const left: Doc<'recordings'>[] = []
  for (const recording of others) if (!(await find(recording))) left.push(recording)
  return left
}

/** A recording with its link, for someone `trainingClient` has let see this client. */
async function show(ctx: QueryCtx, { viewer }: ClientAccess, userId: Id<'users'>, recording: Doc<'recordings'>) {
  const { _id, _creationTime, storageId, seconds, question, answer, watchedAt } = recording
  const author = answer && (await authorOf(ctx, answer.authorId))
  return {
    id: _id,
    at: _creationTime,
    until: recordingUntil(recording),
    seconds: seconds ?? null,
    url: await ctx.storage.getUrl(storageId),
    isNew: viewer === 'coach' && watchedAt === undefined,
    question: question ?? null,
    answer: answer && author
      ? {
          text: answer.text,
          authorName: author.name,
          isAuthorGone: author.isAuthorGone,
          isMine: viewer === 'coach' && answer.authorId === userId,
          at: answer.at,
        }
      : null,
  }
}

/** Gives the client the address to send one file to. `attach` then makes it a recording. */
export const start = mutation({
  args: { exerciseId: v.id('exercises') },
  returns: v.string(),
  handler: async (ctx, { exerciseId }) => {
    const { _id: clientId, role } = await requireUser(ctx)
    if (role !== 'client') throw new ConvexError({ code: 'NOT_ALLOWED' })
    if (!(await exerciseToFilm(ctx, clientId, exerciseId)).exercise) throw new ConvexError({ code: 'EXERCISE_NOT_FOUND' })
    const places = await recordingPlaces(ctx, clientId)
    if (!places) throw new ConvexError({ code: 'NO_COACH' })
    if (places.isFull) throw new ConvexError({ code: 'PLACES_USED' })
    if (!(await hasRoomForAll(ctx))) throw new ConvexError({ code: 'STORAGE_FULL' })
    return await ctx.storage.generateUploadUrl()
  },
})

/** Why a file didn't become a recording. */
const vProblem = v.union(
  v.literal('EXERCISE_GONE'),
  v.literal('NO_COACH'),
  v.literal('PLACES_USED'),
  v.literal('TOO_LARGE'),
  v.literal('NOT_A_VIDEO'),
  /** All clients' recordings together leave no room for it. */
  v.literal('STORAGE_FULL'),
  /** There is no such file, or not any more: it has to be sent again. */
  v.literal('FILE_GONE'),
)

/**
 * Makes a file the client has just sent a recording of an exercise. The id comes from the browser, so
 * nothing about the file is taken for granted. One that is refused is deleted, which an error would
 * undo: hence the `problem` in the answer. One that is in a recording already is never deleted here.
 */
export const attach = mutation({
  args: {
    exerciseId: v.id('exercises'),
    storageId: v.id('_storage'),
    seconds: v.optional(v.number()),
    question: v.string(),
  },
  returns: v.union(v.object({ id: v.id('recordings') }), v.object({ problem: vProblem })),
  handler: async (ctx, { exerciseId, storageId, seconds, question }) => {
    const { _id: clientId, role } = await requireUser(ctx)
    if (role !== 'client') throw new ConvexError({ code: 'NOT_ALLOWED' })
    const text = checkText(question, MAX_COMMENT)
    const { exercise } = await exerciseToFilm(ctx, clientId, exerciseId)

    const existing = await recordingWith(ctx, storageId)
    if (existing) {
      // Sent twice, when the first answer got lost on the way. It may be at a copy, from another plan.
      const filmed = await ctx.db.get('exercises', exerciseId)
      if (existing.clientId === clientId && filmed && existing.lineId === lineOf(filmed)) return { id: existing._id }
      // Someone else's, which must look like none.
      return { problem: 'FILE_GONE' as const }
    }
    const file = await ctx.db.system.get('_storage', storageId)
    if (!file) return { problem: 'FILE_GONE' as const }

    const places = await recordingPlaces(ctx, clientId)
    const problem = !exercise
      ? ('EXERCISE_GONE' as const)
      : !places
        ? ('NO_COACH' as const)
        : places.isFull
          ? ('PLACES_USED' as const)
          : file.size > MAX_RECORDING_SIZE
            ? ('TOO_LARGE' as const)
            : !file.contentType?.toLowerCase().startsWith('video/')
              ? ('NOT_A_VIDEO' as const)
              : !(await hasRoomForAll(ctx, file.size))
                ? ('STORAGE_FULL' as const)
                : null
    if (!exercise || problem) {
      await deleteUnusedFile(ctx, storageId)
      return { problem: problem ?? ('EXERCISE_GONE' as const) }
    }
    const id = await addRecording(ctx, {
      clientId,
      exerciseId: exercise._id,
      lineId: lineOf(exercise),
      storageId,
      size: file.size,
      // Only for showing, so one that makes no sense is left out.
      ...(seconds !== undefined && Number.isFinite(seconds) && seconds > 0 && { seconds }),
      ...(text && { question: text }),
    })
    return { id }
  },
})

/**
 * Deletes the client's own recording for good. Nothing when it is gone already, or of someone else,
 * which must look the same.
 */
export const remove = mutation({
  args: { id: v.id('recordings') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const { _id: userId, role } = await requireUser(ctx)
    const recording = await ctx.db.get('recordings', id)
    if (role === 'client' && recording?.clientId === userId) await deleteRecording(ctx, recording)
    return null
  },
})

/** The recording, when the signed-in user is its client's current coach. Someone else's is like none at all. */
async function requireForCoach(ctx: QueryCtx, id: Id<'recordings'>): Promise<Doc<'recordings'>> {
  const recording = await ctx.db.get('recordings', id)
  const access = recording && !isExpired(recording) ? await trainingClient(ctx, recording.clientId) : null
  if (!recording || !access) throw new ConvexError({ code: 'RECORDING_NOT_FOUND' })
  await requireTrainingClient(ctx, recording.clientId, 'answerRecordings')
  return recording
}

/** The coach has begun to play a recording: it is no longer new, for any later coach either. */
export const watch = mutation({
  args: { id: v.id('recordings') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const { watchedAt } = await requireForCoach(ctx, id)
    if (watchedAt === undefined) await ctx.db.patch('recordings', id, { watchedAt: Date.now() })
    return null
  },
})

/** Writes the coach's answer to a recording, or changes the one they wrote. There is only one. */
export const answer = mutation({
  args: { id: v.id('recordings'), text: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, text }) => {
    const { answer: written } = await requireForCoach(ctx, id)
    const { _id: authorId } = await requireUser(ctx)
    if (written && written.authorId !== authorId) throw new ConvexError({ code: 'NOT_YOUR_ANSWER' })
    await ctx.db.patch('recordings', id, {
      answer: { text: checkComment(text), authorId, at: written?.at ?? Date.now() },
    })
    return null
  },
})

/** How many recordings or files one transaction goes through. */
const BATCH = 100

/** Deletes the recordings that are 30 days old, the oldest first, with their files. */
export const deleteExpired = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const expired = await ctx.db
      .query('recordings')
      .withIndex('by_creation_time', (q) => q.lte('_creationTime', Date.now() - RECORDING_KEPT_MS))
      .take(BATCH)
    for (const recording of expired) await deleteRecording(ctx, recording)
    if (expired.length === BATCH) await ctx.scheduler.runAfter(0, internal.recordings.deleteExpired, {})
    return null
  },
})

/**
 * Deletes files that never became a recording: the upload was cancelled, or the app closed before the
 * end. It goes through all files that are not just being sent, from the first one at every run.
 */
export const deleteUnusedFiles = internalMutation({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { cursor }) => {
    const { page, isDone, continueCursor } = await ctx.db.system.query('_storage').paginate({ cursor, numItems: BATCH })
    let isPast = false
    for (const { _id, _creationTime } of page) {
      if (_creationTime > Date.now() - UNUSED_FILE_KEPT_MS) isPast = true
      else if (!(await isFileUsed(ctx, _id))) await ctx.storage.delete(_id)
    }
    // They come in the order they were sent, so all the rest are newer still.
    if (!isDone && !isPast) {
      await ctx.scheduler.runAfter(0, internal.recordings.deleteUnusedFiles, { cursor: continueCursor })
    }
    return null
  },
})
