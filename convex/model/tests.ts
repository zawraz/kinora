import { ConvexError, v, type Infer } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { LEVELS, MAX_METERS, MAX_PULSE, MIN_PULSE, paceOf, type Level, type Paces } from './endurance'
import { measurementToChange } from './measurements'

// Tests a client repeats to see whether they got better. A test is described by what it measures, so
// that all of them are entered, shown and compared by the same code. Everything is whole, in base units:
// metres, seconds, tenths of a kilogram, reps, heartbeats a minute and tenths of a kilometre an hour.

/** What a test can measure. */
export const vQuantity = v.union(
  v.literal('distance'),
  v.literal('time'),
  v.literal('weight'),
  v.literal('reps'),
  v.literal('pulse'),
  v.literal('speed'),
)
export type Quantity = Infer<typeof vQuantity>
/** In the order they are chosen, entered and shown. */
export const QUANTITIES: readonly Quantity[] = vQuantity.members.map((member) => member.value)
/** What can be shown of one; the pace is in seconds for a kilometre, and always worked out. */
export type ShownQuantity = Quantity | 'pace'

/** What was measured, each in its base unit. */
export const vNumbers = v.object({
  distance: v.optional(v.number()),
  time: v.optional(v.number()),
  weight: v.optional(v.number()),
  reps: v.optional(v.number()),
  pulse: v.optional(v.number()),
  speed: v.optional(v.number()),
} satisfies Record<Quantity, unknown>)
export type Numbers = Infer<typeof vNumbers>

/** The longest instructions a coach can write for a test, max lifts included. */
export const MAX_HOW = 500

export type TestShape = {
  /** In the order they are entered; all of them are required. */
  measures: {
    what: Quantity
    /** How a distance or a time is shown; it is stored in metres or seconds either way. */
    unit?: 'm' | 'km' | 's' | 'min'
    /** The number is a multiple of this. */
    step?: number
  }[]
  /** What says whether the test got better, and whether less of it is better. */
  decides: { what: ShownQuantity; isLessBetter?: boolean }
  /** How long it takes, for the timer; missing when that is not set. */
  seconds?: number
  /** What is worked out from the distance and the time. Never stored. */
  workedOut?: 'pace' | 'speed'
}

/** The tests every client has. Their names and instructions are in the app's texts. */
export const vTestKey = v.union(v.literal('talk'), v.literal('threshold'), v.literal('mas'))
export type TestKey = Infer<typeof vTestKey>
export const TEST_KEYS: readonly TestKey[] = vTestKey.members.map((member) => member.value)

/** What a result is of: one of those, or a test the client got from their coach. */
export const vTestId = v.union(...vTestKey.members, v.id('clientTests'))
export type TestId = Infer<typeof vTestId>
export const isBuiltIn = (test: TestId): test is TestKey => (TEST_KEYS as readonly string[]).includes(test)

/** Each of them measures one level of endurance trainings. */
export const BUILT_IN: Record<TestKey, TestShape & { level: Level }> = {
  talk: { level: 'easy', measures: [{ what: 'pulse' }, { what: 'speed' }], decides: { what: 'speed' } },
  threshold: {
    level: 'threshold',
    measures: [{ what: 'pulse' }, { what: 'distance', unit: 'm' }],
    decides: { what: 'pace', isLessBetter: true },
    seconds: 30 * 60,
    workedOut: 'pace',
  },
  mas: {
    level: 'mas',
    measures: [{ what: 'distance', unit: 'm', step: 10 }],
    decides: { what: 'distance' },
    seconds: 5 * 60,
    workedOut: 'speed',
  },
}

/** Anything outside these is a slip. */
const LIMITS: Record<Quantity, { min: number; max: number }> = {
  distance: { min: 1, max: MAX_METERS },
  time: { min: 1, max: 24 * 60 * 60 },
  weight: { min: 5, max: 10_000 },
  reps: { min: 1, max: 1000 },
  pulse: { min: MIN_PULSE, max: MAX_PULSE },
  speed: { min: 10, max: 600 },
}

const speedOf = (meters: number, seconds: number) => (meters * 36) / seconds

/** What can be entered: in a set time, only as far as the slowest and the fastest speed get. */
export function limitsOf({ seconds, measures }: Pick<TestShape, 'seconds' | 'measures'>, what: Quantity): { min: number; max: number } {
  const limits = LIMITS[what]
  if (what !== 'distance' || seconds === undefined) return limits
  const step = measures.find((measure) => measure.what === what)?.step ?? 1
  const metersAt = (speed: number) => (speed * seconds) / 36
  return {
    min: Math.ceil(metersAt(LIMITS.speed.min) / step) * step,
    max: Math.min(limits.max, Math.floor(metersAt(LIMITS.speed.max) / step) * step),
  }
}

/** What a result has although the test doesn't measure it any more. */
export const leftIn = ({ measures }: Pick<TestShape, 'measures'>, numbers: Numbers): Quantity[] =>
  QUANTITIES.filter((what) => numbers[what] !== undefined && !measures.some((measure) => measure.what === what))

/**
 * Throws unless there is everything the test measures, nothing else, and it can be true. A corrected
 * result (`before`) needs what it had, and may get what the test measures only since then.
 */
export function checkNumbers(shape: TestShape, numbers: Numbers, before?: Numbers): Numbers {
  const areRight = QUANTITIES.every((what) => {
    const value = numbers[what]
    const measure = shape.measures.find((each) => each.what === what)
    const had = before?.[what] !== undefined
    if (value === undefined) return before ? !had : !measure
    const { min, max } = limitsOf(shape, what)
    return (measure !== undefined || had) && Number.isInteger(value) && value % (measure?.step ?? 1) === 0 && value >= min && value <= max
  })
  if (!areRight) throw new ConvexError({ code: 'INVALID_RESULT' })
  return numbers
}

/**
 * A number of a result as it is shown, entered or worked out; null when the result doesn't tell. A speed
 * that the test measures is never worked out: it need not be the average one.
 */
export function numberOf({ seconds, workedOut }: Pick<TestShape, 'seconds' | 'workedOut'>, numbers: Numbers, what: ShownQuantity): number | null {
  if (what !== 'pace' && numbers[what] !== undefined) return numbers[what]
  const { distance: meters, speed } = numbers
  const time = seconds ?? numbers.time
  if (what === 'speed') return workedOut === 'speed' && meters && time ? Math.round(speedOf(meters, time)) : null
  if (what !== 'pace') return null
  const pace = speed ? 36_000 / speed : paceOf({ meters, seconds: time })
  return pace === null ? null : Math.round(pace)
}

/** What a result is shown by. A distance that only served to work out what decides is left out. */
export function shownIn({ measures, decides, workedOut }: TestShape): ShownQuantity[] {
  const entered = measures.map(({ what }) => what).filter((what) => decides.what !== workedOut || what !== 'distance')
  return workedOut ? [...entered, workedOut] : entered
}

/** Whether a result is better than the one before, and by how much of what decides; null when they can't be compared. */
export function changeSince(shape: TestShape, numbers: Numbers, before: Numbers): { is: 'better' | 'worse' | 'same'; by: number } | null {
  const { what, isLessBetter = false } = shape.decides
  const [now, then] = [numberOf(shape, numbers, what), numberOf(shape, before, what)]
  if (now === null || then === null) return null
  return { is: now === then ? 'same' : now < then === isLessBetter ? 'better' : 'worse', by: Math.abs(now - then) }
}

export const areSameNumbers = (a: Numbers, b: Numbers): boolean => QUANTITIES.every((what) => a[what] === b[what])

/** What a test of the client measures; null when they have no such test, as when it was taken off or is someone else's. */
export async function shapeOf(ctx: QueryCtx, clientId: Id<'users'>, test: TestId): Promise<TestShape | null> {
  if (isBuiltIn(test)) return BUILT_IN[test]
  const own = await ctx.db.get('clientTests', test)
  return own?.clientId === clientId && own.takenOffAt === undefined ? own : null
}

/** A client's results of a test, the newest day first. There is one a day at most. */
export const resultsOf = (ctx: QueryCtx, clientId: Id<'users'>, test: TestId) =>
  ctx.db
    .query('testResults')
    .withIndex('by_clientId_and_test_and_date', (q) => q.eq('clientId', clientId).eq('test', test))
    .order('desc')

/** The result of one day, if there is one. */
export const resultOn = (ctx: QueryCtx, clientId: Id<'users'>, test: TestId, date: string): Promise<Doc<'testResults'> | null> =>
  ctx.db
    .query('testResults')
    .withIndex('by_clientId_and_test_and_date', (q) => q.eq('clientId', clientId).eq('test', test).eq('date', date))
    .unique()

/**
 * The result, for the client or their current coach to change; null for anyone else, as for none. One of a
 * test that was taken off is out of reach until that comes back.
 */
export async function resultToChange(ctx: QueryCtx, id: Id<'testResults'>): Promise<Doc<'testResults'> | null> {
  const result = await measurementToChange(ctx, await ctx.db.get('testResults', id), 'changeTestResults')
  return result && (await shapeOf(ctx, result.clientId, result.test)) && result
}

const vLevelTest = v.object({
  test: vTestKey,
  /** The day of the result. */
  date: v.string(),
  pulse: v.optional(v.number()),
  pace: v.optional(v.number()),
})
/** What the latest test of each level says; a level without one is missing, and so is what its test doesn't measure. */
export const vLevelTests = v.object({
  easy: v.optional(vLevelTest),
  threshold: v.optional(vLevelTest),
  mas: v.optional(vLevelTest),
})
export type LevelTests = Infer<typeof vLevelTests>

export async function levelTestsOf(ctx: QueryCtx, clientId: Id<'users'>): Promise<LevelTests> {
  const tests: LevelTests = {}
  for (const test of TEST_KEYS) {
    const latest = await resultsOf(ctx, clientId, test).first()
    if (!latest) continue
    const { pulse } = latest.numbers
    const pace = numberOf(BUILT_IN[test], latest.numbers, 'pace')
    tests[BUILT_IN[test].level] = {
      test,
      date: latest.date,
      ...(pulse !== undefined && { pulse }),
      ...(pace !== null && { pace }),
    }
  }
  return tests
}

/** The pace at each level: of its test, or else what the client last did in a training. */
export function pacesWith(tests: LevelTests, done: Paces): Paces {
  const paces: Paces = {}
  for (const level of LEVELS) {
    const pace = tests[level]?.pace ?? done[level]
    if (pace !== undefined) paces[level] = pace
  }
  return paces
}
