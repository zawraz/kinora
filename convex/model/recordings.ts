import type { Doc, Id } from '../_generated/dataModel'
import type { MutationCtx, QueryCtx } from '../_generated/server'
import { billingPlanIdOf } from './billing'
import { BILLING_PLANS, hasPlanWithMore, hasRoomFor } from './billingPlans'
import { activeCoaching } from './coachings'
import { currentStep, finishedSteps } from './steps'

/** The largest file, in bytes, on every billing plan. How long the video is doesn't matter. */
export const MAX_RECORDING_SIZE = 50 * 1024 * 1024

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
export async function deleteRecording(ctx: MutationCtx, { _id, storageId }: Doc<'recordings'>): Promise<void> {
  await ctx.db.delete('recordings', _id)
  await deleteUnusedFile(ctx, storageId)
}

/** Copies of an exercise to look through for one in the plan: more than a year of weeks has. */
const MAX_COPIES = 60

/** Where in the plan a recording can be opened: the exercise, and its week when each week has its own. */
export type RecordingPlace = { exerciseId: Id<'exercises'>; step: string | null }

/**
 * Finds the exercises of recordings in the plan the client follows now: the one a recording was sent
 * from, or a copy of it, that of the week the client is at first. Null once it has left the plan, where
 * nobody could open it.
 */
export async function recordingPlaceFinder(ctx: QueryCtx, clientId: Id<'users'>) {
  const program = await ctx.db
    .query('programs')
    .withIndex('by_clientId_and_state', (q) => q.eq('clientId', clientId).eq('state', 'active'))
    .unique()
  const current = program ? currentStep(program.cycle, await finishedSteps(ctx, program._id)) : null
  const found = new Map<Id<'exercises'>, RecordingPlace | null>()
  // Copies of different exercises are in the same trainings.
  const trainings = new Map<Id<'trainings'>, Doc<'trainings'> | null>()
  const trainingOf = async ({ trainingId }: Doc<'exercises'>) => {
    const known = trainings.get(trainingId)
    if (known !== undefined) return known
    const training = await ctx.db.get('trainings', trainingId)
    trainings.set(trainingId, training)
    return training
  }

  const placeOf = async (exercise: Doc<'exercises'> | null): Promise<RecordingPlace | null> => {
    if (!exercise || exercise.endedAt !== undefined) return null
    const training = await trainingOf(exercise)
    if (!training || training.endedAt !== undefined || training.clientId !== clientId) return null
    if (training.programId !== program?._id) return null
    return { exerciseId: exercise._id, step: training.microcycle ?? null }
  }

  return async ({ exerciseId, lineId }: Doc<'recordings'>): Promise<RecordingPlace | null> => {
    const own = await placeOf(await ctx.db.get('exercises', exerciseId))
    if (own) return own
    const known = found.get(lineId)
    if (known !== undefined) return known
    const copies = await ctx.db
      .query('exercises')
      .withIndex('by_lineId', (q) => q.eq('lineId', lineId))
      .order('desc')
      .take(MAX_COPIES)
    const places: RecordingPlace[] = []
    for (const exercise of [await ctx.db.get('exercises', lineId), ...copies]) {
      const place = await placeOf(exercise)
      if (place) places.push(place)
    }
    const place = places.find(({ step }) => step === current) ?? places.at(-1) ?? null
    found.set(lineId, place)
    return place
  }
}

/**
 * What a client's card says of the new recordings: how many there are, up to one past
 * `MAX_CARD_RECORDINGS`, and where the newest one opens.
 */
export async function cardRecordings(ctx: QueryCtx, clientId: Id<'users'>) {
  const fresh = await newRecordings(ctx, clientId, MAX_CARD_RECORDINGS + 1)
  if (fresh.length === 0) return { new: 0, newest: null }
  const find = await recordingPlaceFinder(ctx, clientId)
  const places: RecordingPlace[] = []
  for (const recording of fresh) {
    const place = await find(recording)
    if (place) places.push(place)
  }
  return { new: places.length, newest: places[0] ?? null }
}
