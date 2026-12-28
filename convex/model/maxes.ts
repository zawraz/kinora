import { ConvexError, v, type Infer } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { vBodyPart } from './bodyParts'
import { activeCoaching } from './coachings'
import { measurementToChange } from './measurements'
import { ownFinder, partsOf, whatIsOwn } from './ownExercises'
import { followedPlan } from './programs'
import { MAX_HOW } from './tests'
import { activeExercises, checkText, MAX_KG } from './trainings'

/*
 * The most a client can lift for one clean rep, in the exercises their coach chose for them. An exercise
 * is the one in the library or the coach's own, never a row of a plan, so the results stay when plans
 * change; one typed in for a single training can't be tested. What was skipped has no max that day.
 */

export const vLift = v.union(v.id('library'), v.id('ownExercises'))
export type LiftId = Infer<typeof vLift>

/** In kilograms, which stay exact, as they are whole halves. */
export const vMax = v.object({ exercise: vLift, kg: v.number() })
export type Max = Infer<typeof vMax>

/** The most exercises on a client's list: each is a card to go through. */
export const MAX_LIFTS = 20
/** Every max is a multiple of this, as on the ruler; it is the smallest one too. */
export const MAX_STEP = 0.5
/** The most entries on the graphs, the newest ones: one a week for almost 40 years. */
const MAX_POINTS = 2000

/** Whether a number of kilograms can be entered. */
export const isMax = (kg: number): boolean => kg > 0 && kg <= MAX_KG && Number.isInteger(kg / MAX_STEP)

/** Whether two entries have the same exercises with the same numbers, in whatever order. */
export const areSameMaxes = (a: Max[], b: Max[]): boolean =>
  a.length === b.length && a.every(({ exercise, kg }) => b.some((other) => other.exercise === exercise && other.kg === kg))

export const areSameLifts = (a: LiftId[], b: LiftId[]): boolean => a.length === b.length && a.every((id, index) => id === b[index])

const checkOnce = (ids: LiftId[]) => {
  if (new Set(ids).size !== ids.length) throw new ConvexError({ code: 'EXERCISE_TWICE' })
}

/** What someone enters: at least one max, each of another exercise, and only of those that can be entered. */
export function checkMaxes(maxes: Max[], canEnter: ReadonlySet<LiftId>): Max[] {
  if (maxes.length === 0) throw new ConvexError({ code: 'MAXES_EMPTY' })
  if (!maxes.every(({ kg }) => isMax(kg))) throw new ConvexError({ code: 'INVALID_MAX' })
  checkOnce(maxes.map(({ exercise }) => exercise))
  if (!maxes.every(({ exercise }) => canEnter.has(exercise))) throw new ConvexError({ code: 'EXERCISES_CHANGED' })
  return maxes
}

/** An exercise as it is shown. A coach's own has no name once it is deleted, nor for another coach's client. */
export const vShownLift = v.object({
  id: vLift,
  name: v.string(),
  bodyParts: v.array(vBodyPart),
  missing: v.optional(v.union(v.literal('deleted'), v.literal('private'))),
})
export type ShownLift = Infer<typeof vShownLift>

/** Tells what each exercise is for a client now, by the name it has now. */
export async function liftFinder(ctx: QueryCtx, clientId: Id<'users'>) {
  const coachId = (await activeCoaching(ctx, clientId))?.coachId
  return async (id: LiftId): Promise<ShownLift> => {
    const ownId = ctx.db.normalizeId('ownExercises', id)
    if (ownId) {
      const { name, bodyParts, missing } = whatIsOwn(await ctx.db.get('ownExercises', ownId), coachId)
      return { id, name, bodyParts, ...(missing && { missing }) }
    }
    const libraryId = ctx.db.normalizeId('library', id)
    const found = libraryId && (await ctx.db.get('library', libraryId))
    return found ? { id, name: found.name, bodyParts: partsOf(found) } : { id, name: '', bodyParts: [], missing: 'deleted' }
  }
}

/** What the coach chose for a client; null until they do. */
export const maxTestOf = (ctx: QueryCtx, clientId: Id<'users'>): Promise<Doc<'maxTests'> | null> =>
  ctx.db
    .query('maxTests')
    .withIndex('by_clientId', (q) => q.eq('clientId', clientId))
    .unique()

/** The exercises on a client's list that can be entered: those still there. */
export async function liftsToEnter(ctx: QueryCtx, clientId: Id<'users'>): Promise<Set<LiftId>> {
  const find = await liftFinder(ctx, clientId)
  const lifts = await Promise.all(((await maxTestOf(ctx, clientId))?.exercises ?? []).map(find))
  return new Set(lifts.filter(({ missing }) => !missing).map(({ id }) => id))
}

/**
 * The list to store: each exercise once, from the library or the coach's own. One that was on it before
 * can stay, also when it is another coach's or was deleted.
 */
export async function checkLifts(ctx: QueryCtx, ids: LiftId[], before: LiftId[], coachId: Id<'users'>): Promise<LiftId[]> {
  if (ids.length > MAX_LIFTS) throw new ConvexError({ code: 'TOO_MANY_EXERCISES' })
  checkOnce(ids)
  for (const id of ids) {
    if (before.includes(id)) continue
    const ownId = ctx.db.normalizeId('ownExercises', id)
    const libraryId = ctx.db.normalizeId('library', id)
    const isThere = ownId
      ? !whatIsOwn(await ctx.db.get('ownExercises', ownId), coachId).missing
      : libraryId && (await ctx.db.get('library', libraryId))
    if (!isThere) throw new ConvexError({ code: 'EXERCISE_NOT_FOUND' })
  }
  return ids
}

/** How to do the test in the coach's words; null for the app's own. */
export function checkHow(how: string | null): string | null {
  if (how === null) return null
  const text = checkText(how, MAX_HOW)
  if (!text) throw new ConvexError({ code: 'HOW_MISSING' })
  return text
}

/** A client's entries, the newest day first. There is one a day at most. */
export const maxesOf = (ctx: QueryCtx, clientId: Id<'users'>) =>
  ctx.db
    .query('maxResults')
    .withIndex('by_clientId_and_date', (q) => q.eq('clientId', clientId))
    .order('desc')

/** The entry of one day, if there is one. */
export const maxesOn = (ctx: QueryCtx, clientId: Id<'users'>, date: string): Promise<Doc<'maxResults'> | null> =>
  ctx.db
    .query('maxResults')
    .withIndex('by_clientId_and_date', (q) => q.eq('clientId', clientId).eq('date', date))
    .unique()

/** The entry, for the client or their current coach to change; null for anyone else, as for none. */
export const maxesToChange = async (ctx: QueryCtx, id: Id<'maxResults'>): Promise<Doc<'maxResults'> | null> =>
  await measurementToChange(ctx, await ctx.db.get('maxResults', id), 'changeTestResults')

/** What was lifted on a day. */
export type MaxPoint = { day: string; maxes: Max[] }

/** The entries for the graphs, the oldest first. */
export const maxPoints = async (ctx: QueryCtx, clientId: Id<'users'>): Promise<MaxPoint[]> =>
  (await maxesOf(ctx, clientId).take(MAX_POINTS)).reverse().map(({ date, maxes }) => ({ day: date, maxes }))

/** The exercises in the plan a client follows that can be tested, those counted in reps, each once, in its order. */
export async function liftsInPlan(ctx: QueryCtx, clientId: Id<'users'>, coachId: Id<'users'>): Promise<{ id: LiftId; name: string }[]> {
  const { trainings } = await followedPlan(ctx, clientId)
  const inTrainings = await Promise.all(trainings.filter(({ kind }) => kind !== 'endurance').map(({ _id }) => activeExercises(ctx, _id)))
  const findOwn = ownFinder(ctx)
  const names = new Map<LiftId, string>()
  for (const exercise of inTrainings.flat()) {
    if (exercise.measure !== 'reps') continue
    if (!('ownId' in exercise)) {
      if (exercise.libraryId && !names.has(exercise.libraryId)) names.set(exercise.libraryId, exercise.name)
    } else if (!names.has(exercise.ownId)) {
      const { name, missing } = whatIsOwn(await findOwn(exercise.ownId), coachId)
      if (!missing) names.set(exercise.ownId, name)
    }
  }
  return [...names].map(([id, name]) => ({ id, name }))
}

// What one query may read, well within Convex's limits: the results of about three years, and one
// exercise for each line of copies in them.
const MAX_RESULTS_READ = 5000
const MAX_EXERCISES_READ = 1000

/**
 * The heaviest weight a client did in each of these exercises, in any plan, to the nearest mark of the
 * ruler. Weight that a machine took off doesn't count. It only says where the ruler rests the first time.
 */
export async function heaviestOf(ctx: QueryCtx, clientId: Id<'users'>, lifts: LiftId[]): Promise<Max[]> {
  // By line: every week of a periodized plan has its own copy, and what a copy is an exercise of never changes.
  const heaviest = new Map<Id<'exercises'>, { exerciseId: Id<'exercises'>; kg: number }>()
  const results = await ctx.db
    .query('results')
    .withIndex('by_clientId', (q) => q.eq('clientId', clientId))
    .order('desc')
    .take(MAX_RESULTS_READ)
  for (const { exerciseId, lineId, sets } of results) {
    const kg = Math.max(...sets.map((set) => set.kg ?? 0))
    const line = lineId ?? exerciseId
    if (kg > (heaviest.get(line)?.kg ?? 0)) heaviest.set(line, { exerciseId, kg })
  }
  const found = new Map<LiftId, number>()
  await Promise.all(
    [...heaviest.values()].slice(0, MAX_EXERCISES_READ).map(async ({ exerciseId, kg }) => {
      const exercise = await ctx.db.get('exercises', exerciseId)
      const id = exercise && ('ownId' in exercise ? exercise.ownId : exercise.libraryId)
      if (id && kg > (found.get(id) ?? 0)) found.set(id, kg)
    }),
  )
  return lifts.flatMap((exercise) => {
    const kg = found.get(exercise)
    return kg === undefined ? [] : [{ exercise, kg: Math.max(MAX_STEP, Math.round(kg / MAX_STEP) * MAX_STEP) }]
  })
}
