import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { BODY_PARTS, type BodyPart } from './bodyParts'
import { addDays, checkDate } from './dates'
import { bodyPartsOf, ownFinder, whatIs } from './ownExercises'
import { activeProgram, trainingsIn } from './programs'

/** Far more results than one person has in a week. */
const MAX_WEEK_RESULTS = 500
// A cycle can last a year and more. A query may read 32,000 documents, and look up 4096 one by one:
// what is left over is for the trainings and for the coach's own exercises.
const MAX_CYCLE_RESULTS = 20_000
const MAX_CYCLE_EXERCISES = 3000

/** The sets done of one exercise in a plan, and the parts it works. */
export type Work = { exercise: Doc<'exercises'>; parts: BodyPart[]; sets: number }

/** What was done of each exercise in these results, in the order they were first done. */
export async function workIn(ctx: QueryCtx, results: Doc<'results'>[], findOwn = ownFinder(ctx)): Promise<Work[]> {
  const setsOf = new Map<Id<'exercises'>, number>()
  for (const { exerciseId, sets } of results) setsOf.set(exerciseId, (setsOf.get(exerciseId) ?? 0) + sets.length)
  const work = await Promise.all(
    // Exercises removed from the plan or deleted since then still count: the work was done.
    [...setsOf].map(async ([id, sets]) => {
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

/**
 * What a client did in the plan they follow now, from its first day. Null when it is more than can
 * be read at once, as a part of it would give a wrong number.
 */
export async function cycleWork(ctx: QueryCtx, clientId: Id<'users'>, findOwn = ownFinder(ctx)): Promise<Work[] | null> {
  const program = await activeProgram(ctx, clientId)
  const startedOn = program?.startedOn
  const results = await ctx.db
    .query('results')
    .withIndex('by_clientId_and_date', (q) => q.eq('clientId', clientId).gte('date', startedOn ?? ''))
    .take(MAX_CYCLE_RESULTS + 1)
  const exercises = new Set(results.map(({ exerciseId }) => exerciseId))
  if (results.length > MAX_CYCLE_RESULTS || exercises.size > MAX_CYCLE_EXERCISES) return null
  const work = await workIn(ctx, results, findOwn)
  // A client's first plan has everything from the start.
  if (!program || startedOn === undefined) return work
  // The plan before may have ended the day this one started.
  const findTraining = trainingFinder(ctx)
  const programs = await Promise.all(work.map(async ({ exercise }) => (await findTraining(exercise.trainingId))?.programId))
  return work.filter((_, index) => programs[index] === program._id)
}

/** Reads a training, a repeated one only once. */
function trainingFinder(ctx: QueryCtx) {
  const found = new Map<Id<'trainings'>, Promise<Doc<'trainings'> | null>>()
  return (id: Id<'trainings'>) => {
    const training = found.get(id) ?? ctx.db.get('trainings', id)
    found.set(id, training)
    return training
  }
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
): Promise<Map<BodyPart, DoneExercise[]>> {
  const findTraining = trainingFinder(ctx)
  const named = await Promise.all(
    work.map(async ({ exercise, parts, sets }) => {
      const { name, missing } = await whatIs(ctx, exercise, coachId, findOwn)
      const training = (await findTraining(exercise.trainingId))?.name ?? ''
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
