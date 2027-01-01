import { ConvexError, v, type Infer } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { vBodyPart } from './bodyParts'
import { activeCoaching } from './coachings'
import { isRir, isRirTarget, vRirTarget } from './effort'
import type { Role } from './roles'
import { currentUser } from './users'

/** Instead of when it ended, on what a coach has added to a client's plan and not saved: it is in no plan yet. */
export const UNSAVED = 'unsaved'
export const vEndedAt = v.union(v.number(), v.literal(UNSAVED))

/** The card colours a training can have; see src/lib/trainingColors.ts. */
export const vTrainingColor = v.union(v.literal('a'), v.literal('b'), v.literal('c'))
export type TrainingColor = Infer<typeof vTrainingColor>
const COLORS: readonly TrainingColor[] = vTrainingColor.members.map((member) => member.value)

/** What a set is counted in. */
export const vMeasure = v.union(v.literal('reps'), v.literal('seconds'))
export type Measure = Infer<typeof vMeasure>

/** One set as done. `kg` is null without a weight, and negative when a machine takes weight off. */
export const vSet = v.object({
  amount: v.number(),
  kg: v.union(v.number(), v.null()),
  /** The machine's resistance, as the machine counts it; missing when it wasn't given. */
  level: v.optional(v.number()),
  /** How hard it was, as reps left, whichever scale it was given in; missing when it wasn't rated. */
  rir: v.optional(v.number()),
})
export type TrainingSet = Infer<typeof vSet>

/**
 * How effort and resistance are sent: null for none. An app still open in a version from before there
 * was any sends nothing, which must not erase what is stored. Null itself is never stored.
 */
const vSentNumber = v.optional(v.union(v.number(), v.null()))
export const vSentSet = vSet.omit('rir', 'level').extend({ rir: vSentNumber, level: vSentNumber })
export type SentSet = Infer<typeof vSentSet>
/** Kilograms are what an exercise goes by when nothing else is stored, as all did at first. */
const vSentLoad = v.union(v.literal('none'), v.literal('kg'), v.literal('level'))
export type Load = Infer<typeof vSentLoad>
const vSentPlan = { rir: v.optional(v.union(vRirTarget, v.null())), load: v.optional(vSentLoad), rest: vSentNumber }

/** What a coach writes about an exercise for one training. */
export const vPlanFields = v.object({
  sets: v.number(),
  measure: vMeasure,
  /** Reps or seconds to aim for, in the coach's own words, such as "6–10"; may be empty. */
  target: v.string(),
  /**
   * The weight to aim for, in kilograms and the coach's own words, such as "60–70" or "−20" for
   * assistance; missing or empty when they gave none.
   */
  weight: v.optional(v.string()),
  /**
   * What a set is done against when it isn't kilograms: a machine's resistance, or nothing at all. The
   * weight and the level both stay while they aren't what is asked for.
   */
  load: v.optional(v.union(v.literal('none'), v.literal('level'))),
  /** The machine's resistance to aim for, in the coach's own words, such as "6–7"; missing or empty when they gave none. */
  level: v.optional(v.string()),
  /** How long to rest between the sets, in seconds; missing without a rest. */
  rest: v.optional(v.number()),
  /**
   * How many reps to leave, whichever scale the coach uses; missing when they gave none. It stays
   * while the exercise counts time, where reps left are not shown.
   */
  rir: v.optional(vRirTarget),
  note: v.string(),
})
export type PlanFields = Infer<typeof vPlanFields>

/** An exercise that belongs to one training: typed by the coach, or copied from the library. */
export const vExerciseFields = vPlanFields.extend({
  name: v.string(),
  /** Which parts it works, for the body map; may be empty. */
  bodyParts: v.array(vBodyPart),
  /** Where it was picked from, for how to do it; missing when the coach typed it. */
  libraryId: v.optional(v.id('library')),
})
export type ExerciseFields = Infer<typeof vExerciseFields>

/** One of the coach's own exercises in a training. Its name and body parts are only there, so they never differ. */
export const vOwnInPlan = vPlanFields.extend({ ownId: v.id('ownExercises') })
export const vAnyExercise = v.union(vExerciseFields, vOwnInPlan)
export type AnyExercise = Infer<typeof vAnyExercise>
/** The same as it is sent, where null is no target for the effort, or no rest. */
export const vSentExercise = v.union(
  vExerciseFields.omit('rir', 'load', 'rest').extend(vSentPlan),
  vOwnInPlan.omit('rir', 'load', 'rest').extend(vSentPlan),
)
export type SentExercise = Infer<typeof vSentExercise>

// They bound what one screen loads, too.
export const MAX_TRAININGS = 10
/** In a whole periodized plan: five a week for a year. */
export const MAX_PLAN_TRAININGS = 260
export const MAX_EXERCISES = 20
export const MAX_SETS = 10

/** What can be done to a client's training, weekly report, goals, visits, points on the body map, body measurements, tests, test results and recordings, and who may: the client, or their current coach. */
const MAY = {
  changePlan: ['coach'],
  reorder: ['coach', 'client'],
  enterResults: ['coach', 'client'],
  complete: ['client'],
  comment: ['client'],
  reply: ['coach'],
  settle: ['coach', 'client'],
  fillReport: ['client'],
  changeGoals: ['coach'],
  changeVisits: ['coach'],
  changePoints: ['coach', 'client'],
  changeMeasurements: ['coach', 'client'],
  changeTests: ['coach'],
  changeTestResults: ['coach', 'client'],
  answerRecordings: ['coach'],
} satisfies Record<string, readonly Role[]>
export type TrainingAction = keyof typeof MAY

export const may = (viewer: Role, action: TrainingAction) => (MAY[action] as readonly Role[]).includes(viewer)

/** A client, and as whom the signed-in user sees them. */
export type ClientAccess = { client: Doc<'users'>; viewer: Role }

/**
 * The client whose training the signed-in user may see, and as whom they see it; null when they may
 * not. Only the client and their current coach may.
 */
export async function trainingClient(ctx: QueryCtx, clientId: Id<'users'>): Promise<ClientAccess | null> {
  const user = await currentUser(ctx)
  if (user?.role === 'client') return user._id === clientId ? { client: user, viewer: 'client' } : null
  if (user?.role !== 'coach') return null
  const coaching = await activeCoaching(ctx, clientId)
  const client = coaching?.coachId === user._id ? await ctx.db.get('users', clientId) : null
  // The coach sees the name they gave the client, if any.
  return client && { client: { ...client, name: coaching?.name ?? client.name }, viewer: 'coach' }
}

/** The same for an id from a page's address, which may be no client's at all. */
export async function clientOf(ctx: QueryCtx, id: string): Promise<ClientAccess | null> {
  const clientId = ctx.db.normalizeId('users', id)
  return clientId && (await trainingClient(ctx, clientId))
}

/** The same, for the client's current coach only. */
export async function clientOfCoach(ctx: QueryCtx, id: string): Promise<ClientAccess | null> {
  const access = await clientOf(ctx, id)
  return access?.viewer === 'coach' ? access : null
}

/** Throws unless the signed-in user may do this to the client's training. */
export async function requireTrainingClient(ctx: QueryCtx, clientId: Id<'users'>, action: TrainingAction): Promise<void> {
  const access = await trainingClient(ctx, clientId)
  if (access === null) throw new ConvexError({ code: 'NOT_YOUR_CLIENT' })
  if (!may(access.viewer, action)) throw new ConvexError({ code: 'NOT_ALLOWED' })
}

/** Stands for the endurance section in the order of a training's exercises. */
export const ENDURANCE = 'endurance'
export const vExerciseOrder = v.array(v.union(v.id('exercises'), v.literal(ENDURANCE)))
export type ExerciseOrder = Infer<typeof vExerciseOrder>

/** The exercises still in a training, in its order, as the client has them. */
export async function activeExercises(ctx: QueryCtx, trainingId: Id<'trainings'>): Promise<Doc<'exercises'>[]> {
  const exercises = await ctx.db
    .query('exercises')
    .withIndex('by_trainingId_and_endedAt', (q) => q.eq('trainingId', trainingId).eq('endedAt', undefined))
    .take(MAX_EXERCISES)
  return inOrder(exercises, (await ctx.db.get('trainings', trainingId))?.exerciseOrder)
}

/** The exercises of a training, or the trainings of a plan, in its order. */
export function inOrder<Row extends Doc<'exercises'> | Doc<'trainings'>>(rows: Row[], order: (Row['_id'] | typeof ENDURANCE)[] = []): Row[] {
  const place = (id: Row['_id']) => {
    const at = order.indexOf(id)
    return at === -1 ? order.length : at
  }
  // A stable sort: those not in the order keep theirs, by when they were added.
  return rows.toSorted((a, b) => place(a._id) - place(b._id))
}

/** How many of a training's exercises come before its endurance; undefined when it is the last, as it is until it is moved. */
export function placeOfEndurance(exercises: Pick<Doc<'exercises'>, '_id'>[], order: ExerciseOrder = []): number | undefined {
  const at = order.indexOf(ENDURANCE)
  if (at === -1) return undefined
  const before = new Set<string>(order.slice(0, at))
  const place = exercises.filter(({ _id }) => before.has(_id)).length
  return place === exercises.length ? undefined : place
}

/** The whole order of exercises that are in it already, with the endurance only where it isn't last. */
export function orderWith(ids: Id<'exercises'>[], place: number | undefined): ExerciseOrder {
  return place === undefined || place >= ids.length ? ids : [...ids.slice(0, place), ENDURANCE, ...ids.slice(place)]
}

/**
 * The plan, when it belongs to no client yet (a template, a draft or the next one) and the signed-in
 * coach is preparing it.
 */
export async function requirePrepared(ctx: QueryCtx, id: Id<'programs'>): Promise<Doc<'programs'>> {
  const program = await preparedProgram(ctx, id)
  if (!program) throw new ConvexError({ code: 'PLAN_NOT_FOUND' })
  return program
}

/** Like `requirePrepared`, but null instead of throwing. */
export async function preparedProgram(ctx: QueryCtx, id: Id<'programs'>): Promise<Doc<'programs'> | null> {
  const user = await currentUser(ctx)
  const program = await ctx.db.get('programs', id)
  if (user?.role !== 'coach' || program?.coachId !== user._id) return null
  if (program.state === 'active' || program.state === 'ended') return null
  // A client who has left this coach takes the plans prepared for them out of reach.
  return program.clientId && !(await trainingClient(ctx, program.clientId)) ? null : program
}

/** Whether the signed-in user may see the training: the client and their coach, or the coach preparing its plan. */
export async function canSeeTraining(ctx: QueryCtx, { clientId, programId }: Doc<'trainings'>): Promise<boolean> {
  return clientId === undefined ? !!programId && (await preparedProgram(ctx, programId)) !== null : (await trainingClient(ctx, clientId)) !== null
}

/**
 * Whether a training or an exercise is still there for the signed-in user to do this to. For a coach who
 * changes the plan it is what the plan will be, with what is new and without what is removed; anything
 * else is about what the client has.
 */
async function isInUse(ctx: QueryCtx, row: Doc<'trainings'> | Doc<'exercises'>, action: TrainingAction): Promise<boolean> {
  const isPlanning = (action === 'changePlan' || action === 'reorder') && (await currentUser(ctx))?.role === 'coach'
  if (!isPlanning) return row.endedAt === undefined
  const isRemoved = row.unsaved && ('kind' in row.unsaved ? row.unsaved.kind === 'removed' : row.unsaved.isRemoved || row.unsaved.isOutOfCycle)
  return (row.endedAt === undefined || row.endedAt === UNSAVED) && !isRemoved
}

/** The training, when it is still in use and the signed-in user may do this to it. Someone else's is like none at all. */
export async function requireTraining(
  ctx: QueryCtx,
  id: Id<'trainings'>,
  action: TrainingAction,
): Promise<Doc<'trainings'>> {
  const training = await ctx.db.get('trainings', id)
  if (!training || !(await isInUse(ctx, training, action)) || !(await canSeeTraining(ctx, training))) throw new ConvexError({ code: 'TRAINING_NOT_FOUND' })
  if (training.clientId === undefined) {
    // Of a plan being prepared, where there is nothing to do but write it.
    if (action !== 'changePlan' && action !== 'reorder') throw new ConvexError({ code: 'NOT_ALLOWED' })
    return training
  }
  await requireTrainingClient(ctx, training.clientId, action)
  const program = training.programId && (await ctx.db.get('programs', training.programId))
  if (program && program.state !== 'active') throw new ConvexError({ code: 'TRAINING_NOT_FOUND' })
  return training
}

/** The same, for what only makes sense in a client's own plan. */
export async function requireClientTraining(
  ctx: QueryCtx,
  id: Id<'trainings'>,
  action: Exclude<TrainingAction, 'changePlan'>,
): Promise<Doc<'trainings'> & { clientId: Id<'users'> }> {
  const { clientId, ...training } = await requireTraining(ctx, id, action)
  return { ...training, clientId: clientId! }
}

/** The exercise, when it is still in use and the signed-in user may do this to it. Someone else's is like none at all. */
export async function requireExercise(
  ctx: QueryCtx,
  id: Id<'exercises'>,
  action: TrainingAction,
): Promise<Doc<'exercises'>> {
  const exercise = await ctx.db.get('exercises', id)
  const training = exercise && (await ctx.db.get('trainings', exercise.trainingId))
  if (!exercise || !(await isInUse(ctx, exercise, action)) || !training || !(await canSeeTraining(ctx, training))) throw new ConvexError({ code: 'EXERCISE_NOT_FOUND' })
  await requireTraining(ctx, exercise.trainingId, action)
  return exercise
}

/** The colour the fewest of the client's trainings have, so that neighbours differ. Endurance trainings are all white and don't count. */
export function nextColor(trainings: Pick<Doc<'trainings'>, 'color' | 'kind'>[]): TrainingColor {
  const uses = (color: TrainingColor) => trainings.filter((training) => !training.kind && training.color === color).length
  return COLORS.reduce((best, color) => (uses(color) < uses(best) ? color : best))
}

export function checkText(text: string, max: number): string {
  const trimmed = text.trim()
  if (trimmed.length > max) throw new ConvexError({ code: 'TOO_LONG' })
  return trimmed
}

export const MAX_NAME = 80
export const MAX_TARGET = 40
export const MAX_NOTE = 500

export function checkName(name: string): string {
  const trimmed = checkText(name, MAX_NAME)
  if (!trimmed) throw new ConvexError({ code: 'NAME_MISSING' })
  return trimmed
}

const isCount = (value: number, max: number) => Number.isInteger(value) && value >= 1 && value <= max

export const MIN_REST = 5
export const MAX_REST = 3600

export function checkExercise({ rir, load, rest, ...fields }: SentExercise): AnyExercise {
  if (!isCount(fields.sets, MAX_SETS)) throw new ConvexError({ code: 'INVALID_SETS' })
  if (rir && !isRirTarget(rir)) throw new ConvexError({ code: 'INVALID_EFFORT' })
  if (typeof rest === 'number' && (!isCount(rest, MAX_REST) || rest < MIN_REST)) throw new ConvexError({ code: 'INVALID_REST' })
  const checked = {
    target: checkText(fields.target, MAX_TARGET),
    ...(fields.weight !== undefined && { weight: checkText(fields.weight, MAX_TARGET) }),
    ...(fields.level !== undefined && { level: checkText(fields.level, MAX_TARGET) }),
    note: checkText(fields.note, MAX_NOTE),
    ...(rir && { rir }),
    ...(load && load !== 'kg' && { load }),
    ...(rest && { rest }),
  }
  if ('ownId' in fields) return { ...fields, ...checked }
  return { ...fields, ...checked, name: checkName(fields.name), bodyParts: [...new Set(fields.bodyParts)] }
}

export const MAX_AMOUNT = 3600
export const MAX_KG = 1000
export const MIN_LEVEL = 1
export const MAX_LEVEL = 100

/**
 * The sets to store. Where nothing was sent about the effort or the resistance, a set keeps what it had
 * in `before`: the one in its place, when it is the same or when there are as many sets as there were.
 */
export function checkSets(sets: SentSet[], before: TrainingSet[] = []): TrainingSet[] {
  const isValid = ({ amount, kg, rir, level }: SentSet) =>
    isCount(amount, MAX_AMOUNT) &&
    (kg === null || (Number.isFinite(kg) && Math.abs(kg) <= MAX_KG)) &&
    (rir === undefined || rir === null || isRir(rir)) &&
    (level === undefined || level === null || isCount(level, MAX_LEVEL))
  if (sets.length < 1 || sets.length > MAX_SETS || !sets.every(isValid)) {
    throw new ConvexError({ code: 'INVALID_SETS' })
  }
  return sets.map(({ rir: sentRir, level: sentLevel, ...set }, place) => {
    const old = before[place]
    const isSame = !!old && (sets.length === before.length || (old.amount === set.amount && old.kg === set.kg))
    const rir = sentRir === undefined && isSame ? old.rir : sentRir
    const level = sentLevel === undefined && isSame ? old.level : sentLevel
    return { ...set, ...(typeof level === 'number' && { level }), ...(typeof rir === 'number' && { rir }) }
  })
}
