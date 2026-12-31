import { ConvexError } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { MutationCtx, QueryCtx } from '../_generated/server'
import { billingPlanIdOf } from './billing'
import { BILLING_PLANS, hasPlanWithMore, hasRoomFor } from './billingPlans'
import { activeCoaching } from './coachings'
import { followedPlan, type FollowedPlan } from './programs'
import { currentStep } from './steps'

/** The largest file, in bytes, on every billing plan. How long the video is doesn't matter. */
export const MAX_RECORDING_SIZE = 50 * 1024 * 1024

/**
 * How much all recordings may take together, in bytes, whoever sent them. The free Convex plan stores 1 GB;
 * the rest of it is for files that are still being sent or never became a recording.
 */
export const MAX_ALL_RECORDINGS_SIZE = 800 * 1024 * 1024

/** How long a recording is kept. */
export const RECORDING_KEPT_MS = 30 * 24 * 60 * 60 * 1000

/**
 * How long a file may be in no recording: far longer than an upload with a few more tries takes, and
 * with the time between two runs of the job still less than a day.
 */
export const UNUSED_FILE_KEPT_MS = 12 * 60 * 60 * 1000

/** They bound what is read at once, also for a client left with more than their coach's plan has now. */
export const MAX_RECORDINGS_SHOWN = 200
/** How far a client's card counts the new ones: it is read for every client at once. */
export const MAX_CARD_RECORDINGS = 20

/** When a recording is deleted. */
export const recordingUntil = ({ _creationTime }: Doc<'recordings'>) => _creationTime + RECORDING_KEPT_MS

/**
 * Whether it should be deleted by now. The job may be late, so nothing shows such a recording. This is
 * the one place where queries read the clock: they run again once the job has deleted it.
 */
export const isExpired = (recording: Doc<'recordings'>) => recordingUntil(recording) <= Date.now()

/** The client's stored recordings, of any exercise, newest first. */
export async function storedRecordings(
  ctx: QueryCtx,
  clientId: Id<'users'>,
  max = MAX_RECORDINGS_SHOWN,
): Promise<Doc<'recordings'>[]> {
  const recordings = await ctx.db
    .query('recordings')
    .withIndex('by_clientId', (q) => q.eq('clientId', clientId))
    .order('desc')
    .take(max)
  return recordings.filter((recording) => !isExpired(recording))
}

/** An exercise and its copies in the client's later plans and weeks have the same recordings, as they do the results. */
export const lineOf = ({ _id, lineId }: Doc<'exercises'>) => lineId ?? _id

/** The recordings of an exercise, newest first. */
export async function recordingsOf(
  ctx: QueryCtx,
  clientId: Id<'users'>,
  lineId: Id<'exercises'>,
): Promise<Doc<'recordings'>[]> {
  const recordings = await ctx.db
    .query('recordings')
    .withIndex('by_clientId_and_lineId', (q) => q.eq('clientId', clientId).eq('lineId', lineId))
    .order('desc')
    .take(MAX_RECORDINGS_SHOWN)
  return recordings.filter((recording) => !isExpired(recording))
}

/** Those no coach has played yet, newest first, `max` at most. */
export async function newRecordings(
  ctx: QueryCtx,
  clientId: Id<'users'>,
  max = MAX_RECORDINGS_SHOWN,
): Promise<Doc<'recordings'>[]> {
  const recordings = await ctx.db
    .query('recordings')
    .withIndex('by_clientId_and_watchedAt', (q) => q.eq('clientId', clientId).eq('watchedAt', undefined))
    .order('desc')
    .take(max)
  return recordings.filter((recording) => !isExpired(recording))
}

/**
 * How many places for recordings the client has on their coach's billing plan, and how many are used.
 * Null without a coach, when they can't add any. More can be used than there are, after a paid plan ends.
 */
export async function recordingPlaces(ctx: QueryCtx, clientId: Id<'users'>) {
  const coaching = await activeCoaching(ctx, clientId)
  if (!coaching) return null
  const planId = await billingPlanIdOf(ctx, coaching.coachId, 'coach')
  const { limits } = BILLING_PLANS[planId]
  // A plan may have more places than a screen shows.
  const stored = await storedRecordings(ctx, clientId, Math.max(limits.recordingsPerClient ?? 0, MAX_RECORDINGS_SHOWN))
  return {
    used: stored.length,
    /** Null is unlimited. */
    limit: limits.recordingsPerClient,
    isFull: !hasRoomFor(limits, 'recordingsPerClient', stored.length),
    canUpgrade: hasPlanWithMore(planId, 'coach', 'recordingsPerClient'),
  }
}

/** How many bytes a recording takes. */
const sizeOf = async (ctx: QueryCtx, { size, storageId }: Doc<'recordings'>) =>
  size ?? (await ctx.db.system.get('_storage', storageId))?.size ?? 0

/** How many bytes all recordings take, those included that are 30 days old and not deleted yet. */
async function allRecordingsSize(ctx: QueryCtx): Promise<number> {
  const counted = await ctx.db.query('recordingsSize').unique()
  if (counted) return counted.bytes
  // Only until the first one is added or deleted: from then on there is a row.
  let bytes = 0
  for await (const recording of ctx.db.query('recordings')) bytes += await sizeOf(ctx, recording)
  return bytes
}

/** Whether a file of `size` bytes fits in what is left for everyone; the largest one unless it is known. */
export async function hasRoomForAll(ctx: QueryCtx, size = MAX_RECORDING_SIZE): Promise<boolean> {
  return (await allRecordingsSize(ctx)) + size <= MAX_ALL_RECORDINGS_SIZE
}

/** Keeps the size of all recordings right. Called before a recording is added (its size) or deleted (minus that). */
async function countRecording(ctx: MutationCtx, change: number): Promise<void> {
  const counted = await ctx.db.query('recordingsSize').unique()
  if (counted) await ctx.db.patch('recordingsSize', counted._id, { bytes: counted.bytes + change })
  else await ctx.db.insert('recordingsSize', { bytes: (await allRecordingsSize(ctx)) + change })
}

/** Adds a recording. Its file has been checked. */
export async function addRecording(
  ctx: MutationCtx,
  recording: Omit<Doc<'recordings'>, '_id' | '_creationTime' | 'size'> & { size: number },
): Promise<Id<'recordings'>> {
  await countRecording(ctx, recording.size)
  return await ctx.db.insert('recordings', recording)
}

/** Whether anything points at the file. Every table with files has to be asked here. */
export async function isFileUsed(ctx: QueryCtx, storageId: Id<'_storage'>): Promise<boolean> {
  return (await recordingWith(ctx, storageId)) !== null
}

/** The recording that has the file. */
export async function recordingWith(ctx: QueryCtx, storageId: Id<'_storage'>): Promise<Doc<'recordings'> | null> {
  return await ctx.db
    .query('recordings')
    .withIndex('by_storageId', (q) => q.eq('storageId', storageId))
    .first()
}

/** Deletes a file, unless something uses it. Nothing when it is gone already. */
export async function deleteUnusedFile(ctx: MutationCtx, storageId: Id<'_storage'>): Promise<void> {
  if (await isFileUsed(ctx, storageId)) return
  if (await ctx.db.system.get('_storage', storageId)) await ctx.storage.delete(storageId)
}

/** Deletes a recording for good, with its question and answer, and its file. */
export async function deleteRecording(ctx: MutationCtx, recording: Doc<'recordings'>): Promise<void> {
  await countRecording(ctx, -(await sizeOf(ctx, recording)))
  await ctx.db.delete('recordings', recording._id)
  await deleteUnusedFile(ctx, recording.storageId)
}

/** Copies of an exercise to look through for one in the plan: more than a year of weeks has. */
const MAX_COPIES = 60

/** Where in the plan a recording can be opened: the exercise, and its week when each week has its own. */
export type RecordingPlace = { exerciseId: Id<'exercises'>; step: string | null }

/**
 * Finds the exercises of recordings in the plan the client follows now (`plan`): the one a recording
 * was sent from, or a copy of it, that of the week the client is at first. Null once it has left the
 * plan, where nobody could open it.
 */
export function recordingPlaceFinder(ctx: QueryCtx, { program, finished, trainings }: FollowedPlan) {
  const current = program ? currentStep(program.cycle, finished) : null
  const inPlan = new Map(trainings.map((training) => [training._id, training]))
  const found = new Map<Id<'exercises'>, RecordingPlace | null>()

  const placeOf = (exercise: Doc<'exercises'> | null): RecordingPlace | null => {
    const training = exercise && exercise.endedAt === undefined ? inPlan.get(exercise.trainingId) : undefined
    return exercise && training ? { exerciseId: exercise._id, step: training.microcycle ?? null } : null
  }
  const copyOf = async (lineId: Id<'exercises'>) => {
    const copies = await ctx.db
      .query('exercises')
      .withIndex('by_lineId', (q) => q.eq('lineId', lineId))
      .order('desc')
      .take(MAX_COPIES)
    const places = copies.map(placeOf).filter((place) => place !== null)
    return places.find(({ step }) => step === current) ?? places.at(-1) ?? null
  }

  const own = async (id: Id<'exercises'>) => placeOf(await ctx.db.get('exercises', id))

  return async (recording: Pick<Doc<'recordings'>, 'exerciseId' | 'lineId'> & { _creationTime?: number }) => {
    const { exerciseId, lineId, _creationTime: sentAt } = recording
    // One from before the plan is most likely at a copy. Looking there first saves a read for each, of
    // which the coach's home has many.
    const isOlder = sentAt !== undefined && new Date(sentAt).toISOString().slice(0, 10) < (program?.startedOn ?? '')
    const first = isOlder ? null : await own(exerciseId)
    if (first) return first
    const known = found.get(lineId)
    if (known !== undefined) return known
    const place =
      (await copyOf(lineId)) ??
      (isOlder ? await own(exerciseId) : null) ??
      (exerciseId === lineId ? null : await own(lineId))
    found.set(lineId, place)
    return place
  }
}

/**
 * How long a recording can still be sent of an exercise that has left the plan: one may be on its way,
 * or filmed and not sent yet. An address for the file is good for an hour, but trying again takes another.
 */
export const SENT_AFTER_MS = 24 * 60 * 60 * 1000

/**
 * The exercise a new recording by the client is of, given the one they filmed: that one, or its copy
 * when the plan has changed meanwhile. Without a copy it is still that one for `SENT_AFTER_MS`, and then
 * null. `isInPlan` tells whether the one they filmed can still be opened in the plan. Throws when it isn't
 * the client's, with the same error as when there is none.
 */
export async function exerciseToFilm(ctx: QueryCtx, clientId: Id<'users'>, id: Id<'exercises'>) {
  const exercise = await ctx.db.get('exercises', id)
  const training = exercise && (await ctx.db.get('trainings', exercise.trainingId))
  if (!exercise || training?.clientId !== clientId) throw new ConvexError({ code: 'EXERCISE_NOT_FOUND' })
  const find = recordingPlaceFinder(ctx, await followedPlan(ctx, clientId))
  const place = await find({ exerciseId: id, lineId: lineOf(exercise) })
  if (place?.exerciseId === id) return { exercise, isInPlan: true }
  if (place) return { exercise: await ctx.db.get('exercises', place.exerciseId), isInPlan: false }
  const program = training.programId && (await ctx.db.get('programs', training.programId))
  // When it first left: the exercise, its training or the whole plan.
  const leftAt = Math.min(...[exercise, training, program].map((each) => (typeof each?.endedAt === 'number' ? each.endedAt : Infinity)))
  const canSend = leftAt !== Infinity && leftAt > Date.now() - SENT_AFTER_MS
  return { exercise: canSend ? exercise : null, isInPlan: false }
}

/**
 * What a client's card says of the new recordings: how many there are, up to one past
 * `MAX_CARD_RECORDINGS`, and where the newest one opens.
 */
export async function cardRecordings(ctx: QueryCtx, clientId: Id<'users'>, plan: FollowedPlan) {
  const fresh = await newRecordings(ctx, clientId, MAX_CARD_RECORDINGS + 1)
  if (fresh.length === 0) return { new: 0, newest: null }
  const find = recordingPlaceFinder(ctx, plan)
  const places: RecordingPlace[] = []
  for (const recording of fresh) {
    const place = await find(recording)
    if (place) places.push(place)
  }
  return { new: places.length, newest: places[0] ?? null }
}
