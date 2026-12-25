import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { BODY_PARTS, type BodyPart } from './bodyParts'
import { addDays, checkDate } from './dates'
import { bodyPartsOf, ownFinder, whatIs } from './ownExercises'
import { activeProgram, trainingsIn } from './programs'

/** Far more results than one person has in a week. */
const MAX_WEEK_RESULTS = 500

/** The sets done of one exercise in a plan, and the parts it works. */
export type Work = { exercise: Doc<'exercises'>; parts: BodyPart[]; sets: number }

/** Reads trainings, a repeated one only once. */
export function trainingFinder(ctx: QueryCtx) {
  const found = new Map<Id<'trainings'>, Promise<Doc<'trainings'> | null>>()
  return {
    find(id: Id<'trainings'>) {
      const training = found.get(id) ?? ctx.db.get('trainings', id)
      found.set(id, training)
      return training
    },
    /** Takes one that is read already. */
    keep(training: Doc<'trainings'>) {
      found.set(training._id, Promise.resolve(training))
    },
  }
}
type Trainings = ReturnType<typeof trainingFinder>

/** How many sets were done of each exercise, in the order of the results. */
function setsByExercise(results: Doc<'results'>[]): Map<Id<'exercises'>, number> {
  const setsOf = new Map<Id<'exercises'>, number>()
  for (const { exerciseId, sets } of results) setsOf.set(exerciseId, (setsOf.get(exerciseId) ?? 0) + sets.length)
  return setsOf
}

/** What was done of each exercise in these results, in their order. */
export async function workIn(ctx: QueryCtx, results: Doc<'results'>[], findOwn = ownFinder(ctx)): Promise<Work[]> {
  const work = await Promise.all(
    // Exercises removed from the plan or deleted since then still count: the work was done.
    [...setsByExercise(results)].map(async ([id, sets]) => {
      const exercise = await ctx.db.get('exercises', id)
      return exercise && { exercise, parts: await bodyPartsOf(ctx, exercise, findOwn), sets }
    }),
  )
  return work.filter((each) => each !== null)
}

/** How many sets each body part got: every set counts once for each part its exercise works. */
export function countSets(work: Pick<Work, 'parts' | 'sets'>[]): { part: BodyPart; sets: number }[] {
  const setsOf = new Map<BodyPart, number>()
  for (const { parts, sets } of work) for (const part of parts) setsOf.set(part, (setsOf.get(part) ?? 0) + sets)
  return BODY_PARTS.map((part) => ({ part, sets: setsOf.get(part) ?? 0 }))
}

/** What a client did in the seven days from this one, oldest first. */
export async function weekResults(ctx: QueryCtx, clientId: Id<'users'>, weekStart: string): Promise<Doc<'results'>[]> {
  const from = checkDate(weekStart)
  return await ctx.db
    .query('results')
    .withIndex('by_clientId_and_date', (q) => q.eq('clientId', clientId).gte('date', from).lt('date', addDays(from, 7)))
    .take(MAX_WEEK_RESULTS)
}

/** Whether a client follows a plan, also one from before there were programs. */
export async function hasCycle(ctx: QueryCtx, clientId: Id<'users'>): Promise<boolean> {
  return (await activeProgram(ctx, clientId)) !== null || (await trainingsIn(ctx, clientId, null)).length > 0
}

/** What has to be left of Convex's limits to read on: more than the next few reads and the rest of the query need. */
const SPARE = { bytesRead: 1024 * 1024, documentsRead: 1000, databaseQueries: 100 }
// Each lookup may read as many documents before it checks again, so together they must stay well within the spare.
const DOCUMENTS_AT_ONCE = 50
const LOOKUPS_AT_ONCE = 5

class TooMuch extends Error {}

/** Throws `TooMuch` well before Convex would stop the query. */
async function checkRoom(ctx: QueryCtx): Promise<void> {
  const { bytesRead, documentsRead, databaseQueries } = await ctx.meta.getTransactionMetrics()
  const isEnough =
    bytesRead.remaining > SPARE.bytesRead &&
    documentsRead.remaining > SPARE.documentsRead &&
    databaseQueries.remaining > SPARE.databaseQueries
  if (!isEnough) throw new TooMuch()
}

async function readAll<T>(ctx: QueryCtx, documents: AsyncIterable<T>): Promise<T[]> {
  const all: T[] = []
  for await (const each of documents) {
    if (all.push(each) % DOCUMENTS_AT_ONCE === 0) await checkRoom(ctx)
  }
  return all
}

/** Looks something up for each item, a few at a time. */
async function readEach<T, R>(ctx: QueryCtx, items: T[], read: (item: T) => Promise<R>): Promise<R[]> {
  const all: R[] = []
  for (let at = 0; at < items.length; at += LOOKUPS_AT_ONCE) {
    await checkRoom(ctx)
    all.push(...(await Promise.all(items.slice(at, at + LOOKUPS_AT_ONCE).map(read))))
  }
  return all
}

/**
 * What a client did in the plan they follow now, on whatever day. Null when it is more than can be
 * read at once, as a part of it would give a wrong number.
 */
export async function cycleWork(
  ctx: QueryCtx,
  clientId: Id<'users'>,
  findOwn = ownFinder(ctx),
  trainings: Trainings = trainingFinder(ctx),
): Promise<Work[] | null> {
  try {
    return await planWork(ctx, clientId, findOwn, trainings)
  } catch (error) {
    if (error instanceof TooMuch) return null
    throw error
  }
}

/** The same, but throws `TooMuch`. */
async function planWork(
  ctx: QueryCtx,
  clientId: Id<'users'>,
  findOwn: ReturnType<typeof ownFinder>,
  trainings: Trainings,
): Promise<Work[]> {
  const program = await activeProgram(ctx, clientId)
  // A client's first plan has everything from the start, so also what is from before there were programs.
  const isFirst = program?.startedOn === undefined
  // Those that have left the plan too, and so for the exercises: the work was done.
  const ofPlan = [
    ...(program
      ? await readAll(
          ctx,
          ctx.db.query('trainings').withIndex('by_programId_and_endedAt_and_microcycle', (q) => q.eq('programId', program._id)),
        )
      : []),
    ...(isFirst
      ? await readAll(
          ctx,
          ctx.db
            .query('trainings')
            .withIndex('by_clientId_and_programId_and_endedAt', (q) => q.eq('clientId', clientId).eq('programId', undefined)),
        )
      : []),
  ]
  ofPlan.forEach(trainings.keep)
  // By training, as a long periodized plan has more exercises than a query may look up one by one.
  const inTrainings = await readEach(ctx, ofPlan, ({ _id }) =>
    readAll(ctx, ctx.db.query('exercises').withIndex('by_trainingId_and_endedAt', (q) => q.eq('trainingId', _id))),
  )
  const exercises = new Map(inTrainings.flat().map((exercise) => [exercise._id, exercise]))

  // Nothing can be entered in a plan before it is there, whatever day it is for.
  const results = await readAll(
    ctx,
    ctx.db
      .query('results')
      .withIndex('by_clientId', (q) =>
        isFirst ? q.eq('clientId', clientId) : q.eq('clientId', clientId).gte('_creationTime', program!._creationTime),
      ),
  )
  const done = [...setsByExercise(results)].flatMap(([id, sets]) => {
    const exercise = exercises.get(id)
    return exercise ? [{ exercise, sets }] : []
  })
  const ownIds = new Set(done.flatMap(({ exercise }) => ('ownId' in exercise ? [exercise.ownId] : [])))
  await readEach(ctx, [...ownIds], findOwn)
  return await Promise.all(
    done.map(async ({ exercise, sets }) => ({ exercise, parts: await bodyPartsOf(ctx, exercise, findOwn), sets })),
  )
}

/** An exercise behind a body part's number. */
export type DoneExercise = { name: string; missing?: 'deleted' | 'private'; training: string; sets: number }

/**
 * The exercises behind each part's number, the most sets first. A periodized plan has a copy of a
 * training for each of its weeks: what has the same name in a training of the same name is one here.
 */
export async function exercisesByPart(
  ctx: QueryCtx,
  work: Work[],
  coachId: Id<'users'> | undefined,
  findOwn = ownFinder(ctx),
  trainings: Trainings = trainingFinder(ctx),
): Promise<Map<BodyPart, DoneExercise[]>> {
  const named = await Promise.all(
    work.map(async ({ exercise, parts, sets }) => {
      const { name, missing } = await whatIs(ctx, exercise, coachId, findOwn)
      const training = (await trainings.find(exercise.trainingId))?.name ?? ''
      // Without a name, only which one it is tells it from another.
      const what = 'ownId' in exercise ? exercise.ownId : name.toLowerCase()
      return { key: JSON.stringify([training, what]), parts, done: { name, missing, training, sets } }
    }),
  )
  return new Map(
    BODY_PARTS.map((part) => {
      const same = new Map<string, DoneExercise>()
      for (const { key, parts, done } of named) {
        if (parts.includes(part)) same.set(key, { ...done, sets: done.sets + (same.get(key)?.sets ?? 0) })
      }
      return [part, [...same.values()].sort((a, b) => b.sets - a.sets)]
    }),
  )
}
