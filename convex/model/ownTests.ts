import { ConvexError, v, type Infer } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { QUANTITIES, vQuantity, type Quantity } from './tests'
import { checkName, checkText } from './trainings'

/*
 * Tests a coach makes when the built-in ones are not enough. There are two of each: the coach's own, which
 * they add to any of their clients, and each client's copy, which the coach can adjust. Neither follows
 * the other. Both are a `TestShape`, so their results work like those of the built-in tests.
 */

export const vUnit = v.union(v.literal('m'), v.literal('km'), v.literal('s'), v.literal('min'))
export type Unit = Infer<typeof vUnit>
/** What can be shown in more than one unit; the first is the usual one. */
export const UNITS: Partial<Record<Quantity, readonly Unit[]>> = { distance: ['m', 'km'], time: ['s', 'min'] }

/** What a coach can adjust for one client. */
export const vTestFields = v.object({
  how: v.string(),
  measures: v.array(v.object({ what: vQuantity, unit: v.optional(vUnit) })),
  decides: v.object({ what: vQuantity, isLessBetter: v.boolean() }),
})
export type TestFields = Infer<typeof vTestFields>
export const vOwnTest = vTestFields.extend({ name: v.string() })
export type OwnTestFields = Infer<typeof vOwnTest>

export const MAX_HOW = 500
export const MAX_OWN_TESTS = 50
// The page with a client's tests loads all of them, with two results each.
export const MAX_CLIENT_TESTS = 30

/** Throws unless it says how to do the test, and something it measures decides. */
export function checkTestFields({ how, measures, decides }: TestFields): TestFields {
  const text = checkText(how, MAX_HOW)
  if (!text) throw new ConvexError({ code: 'HOW_MISSING' })
  const inOrder = QUANTITIES.flatMap((what) => measures.find((measure) => measure.what === what) ?? [])
  const hasUnits = inOrder.every(({ what, unit }) => (unit === undefined ? !UNITS[what] : UNITS[what]?.includes(unit)))
  // Twice the same is more than there is in order.
  if (!hasUnits || inOrder.length !== measures.length || !inOrder.some(({ what }) => what === decides.what)) {
    throw new ConvexError({ code: 'INVALID_TEST' })
  }
  return { how: text, measures: inOrder, decides }
}

export const checkOwnTest = ({ name, ...fields }: OwnTestFields): OwnTestFields => ({ name: checkName(name), ...checkTestFields(fields) })

/** Of what has been checked. */
export const areSameFields = (a: TestFields, b: TestFields): boolean =>
  a.how === b.how &&
  a.decides.what === b.decides.what &&
  a.decides.isLessBetter === b.decides.isLessBetter &&
  a.measures.length === b.measures.length &&
  a.measures.every(({ what, unit }, index) => what === b.measures[index]?.what && unit === b.measures[index].unit)

/** A coach's own tests, the oldest first. */
export const testsOfCoach = (ctx: QueryCtx, coachId: Id<'users'>): Promise<Doc<'ownTests'>[]> =>
  ctx.db
    .query('ownTests')
    .withIndex('by_coachId', (q) => q.eq('coachId', coachId))
    .take(MAX_OWN_TESTS)

/** The tests a client got from their coaches, the oldest first. */
export const testsOfClient = (ctx: QueryCtx, clientId: Id<'users'>): Promise<Doc<'clientTests'>[]> =>
  ctx.db
    .query('clientTests')
    .withIndex('by_clientId', (q) => q.eq('clientId', clientId))
    .take(MAX_CLIENT_TESTS)
