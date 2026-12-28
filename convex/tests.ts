import { paginationOptsValidator, paginationResultValidator } from 'convex/server'
import { ConvexError, v } from 'convex/values'
import type { Id } from './_generated/dataModel'
import { mutation, query, type QueryCtx } from './_generated/server'
import { checkPastDate } from './model/dates'
import { maxesOf, maxTestOf } from './model/maxes'
import { shownTest, testsOfClient, vShownTest } from './model/ownTests'
import {
  areSameNumbers,
  checkNumbers,
  resultOn,
  resultsOf,
  resultToChange,
  shapeOf,
  TEST_KEYS,
  vNumbers,
  vTestId,
  type TestId,
} from './model/tests'
import { clientOf, requireTrainingClient } from './model/trainings'
import { currentUser, requireUser } from './model/users'

/** The most results on one graph, the newest ones: 20 years of one a week. */
const MAX_ON_GRAPH = 1040

const vResult = v.object({ id: v.id('testResults'), date: v.string(), numbers: vNumbers })

/** The client, when the signed-in user may see them and they have this test now; else null. */
async function clientWith(ctx: QueryCtx, clientId: string, test: TestId): Promise<Id<'users'> | null> {
  const access = await clientOf(ctx, clientId)
  return access && (await shapeOf(ctx, access.client._id, test)) && access.client._id
}

// Every query answers only the client and their current coach, and anyone else as if there was nothing.

/**
 * Every test with its newest result and the one before it, to tell whether it got better: the built-in
 * ones, then those from a coach, which come with what they are (`own`).
 */
export const latest = query({
  args: { clientId: v.string() },
  returns: v.array(
    v.object({
      test: vTestId,
      last: v.union(v.null(), vResult),
      before: v.union(v.null(), vResult),
      own: v.union(v.null(), vShownTest),
    }),
  ),
  handler: async (ctx, { clientId }) => {
    const access = await clientOf(ctx, clientId)
    if (!access) return []
    const viewerId = (await currentUser(ctx))?._id
    const own = (await testsOfClient(ctx, access.client._id)).map((test) => ({ test: test._id, own: shownTest(test, viewerId) }))
    return await Promise.all(
      [...TEST_KEYS.map((test) => ({ test, own: null })), ...own].map(async ({ test, own }) => {
        const [last = null, before = null] = (await resultsOf(ctx, access.client._id, test).take(2)).map(
          ({ _id, date, numbers }) => ({ id: _id, date, numbers }),
        )
        return { test, last, before, own }
      }),
    )
  },
})

/** The day of the newest result of any test the client has, the max lifts included. */
export const lastDay = query({
  args: { clientId: v.string() },
  returns: v.union(v.null(), v.string()),
  handler: async (ctx, { clientId }) => {
    const access = await clientOf(ctx, clientId)
    if (!access) return null
    // Of each test, because a test that was taken off may have any number of newer ones.
    const tests: TestId[] = [...TEST_KEYS, ...(await testsOfClient(ctx, access.client._id)).map(({ _id }) => _id)]
    const hasMaxes = !!(await maxTestOf(ctx, access.client._id))?.exercises.length
    const newest = await Promise.all([
      ...tests.map((test) => resultsOf(ctx, access.client._id, test).first()),
      ...(hasMaxes ? [maxesOf(ctx, access.client._id).first()] : []),
    ])
    return newest.reduce<string | null>((last, result) => (result && (last === null || result.date > last) ? result.date : last), null)
  },
})

/** The result a day has already, to say so before it is replaced. */
export const onDay = query({
  args: { clientId: v.string(), test: vTestId, date: v.string() },
  returns: v.union(v.null(), vResult),
  handler: async (ctx, { clientId, test, date }) => {
    const of = await clientWith(ctx, clientId, test)
    const result = of && (await resultOn(ctx, of, test, date))
    return result && { id: result._id, date, numbers: result.numbers }
  },
})

/** One result as it is now, for the form that is open for it. Null when it is gone. */
export const byId = query({
  args: { id: v.id('testResults') },
  returns: v.union(v.null(), vResult),
  handler: async (ctx, { id }) => {
    const result = await resultToChange(ctx, id)
    return result && { id, date: result.date, numbers: result.numbers }
  },
})

/** Every result of a test, the newest day first. `at` is when it was first entered, in milliseconds. */
export const entries = query({
  args: { clientId: v.string(), test: vTestId, paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vResult.extend({ at: v.number() })),
  handler: async (ctx, { clientId, test, paginationOpts }) => {
    const of = await clientWith(ctx, clientId, test)
    if (!of) return { page: [], isDone: true, continueCursor: '' }
    const { page, ...rest } = await resultsOf(ctx, of, test).paginate(paginationOpts)
    return { ...rest, page: page.map(({ _id, _creationTime, date, numbers }) => ({ id: _id, date, numbers, at: _creationTime })) }
  },
})

/** The results of a test for its graph, the oldest first. */
export const graph = query({
  args: { clientId: v.string(), test: vTestId },
  returns: v.array(v.object({ day: v.string(), numbers: vNumbers })),
  handler: async (ctx, { clientId, test }) => {
    const of = await clientWith(ctx, clientId, test)
    if (!of) return []
    const newest = await resultsOf(ctx, of, test).take(MAX_ON_GRAPH)
    return newest.reverse().map(({ date, numbers }) => ({ day: date, numbers }))
  },
})

/**
 * Enters the result of a day. A day has one of each test, so it takes the place of the one the person
 * has `seen` there, and is then by whoever saved it. Any other one is refused: they have not been told
 * of it.
 */
export const save = mutation({
  args: {
    clientId: v.id('users'),
    test: vTestId,
    date: v.string(),
    numbers: vNumbers,
    seen: v.union(v.null(), v.object({ id: v.id('testResults'), numbers: vNumbers })),
  },
  returns: v.id('testResults'),
  handler: async (ctx, { clientId, test, date, numbers, seen }) => {
    await requireTrainingClient(ctx, clientId, 'changeTestResults')
    const { _id: authorId } = await requireUser(ctx)
    const shape = await shapeOf(ctx, clientId, test)
    if (!shape) throw new ConvexError({ code: 'TEST_NOT_FOUND' })
    const entry = { date: checkPastDate(date), numbers: checkNumbers(shape, numbers), authorId }
    const taken = await resultOn(ctx, clientId, test, date)
    if (!taken) return await ctx.db.insert('testResults', { clientId, test, ...entry })
    if (taken._id !== seen?.id || !areSameNumbers(taken.numbers, seen.numbers)) throw new ConvexError({ code: 'DAY_TAKEN' })
    await ctx.db.patch('testResults', taken._id, entry)
    return taken._id
  },
})

/**
 * Corrects a result; it stays by whoever added it. It can't move to a day that has another one, which
 * would disappear. `seen` is the result as the person saw it: one that has changed since is refused.
 */
export const update = mutation({
  args: {
    id: v.id('testResults'),
    date: v.optional(v.string()),
    numbers: v.optional(vNumbers),
    seen: v.object({ date: v.string(), numbers: vNumbers }),
  },
  returns: v.null(),
  handler: async (ctx, { id, date, numbers, seen }) => {
    const result = await resultToChange(ctx, id)
    const shape = result && (await shapeOf(ctx, result.clientId, result.test))
    if (!shape) throw new ConvexError({ code: 'RESULT_NOT_FOUND' })
    const change = {
      ...(date !== undefined && { date: checkPastDate(date) }),
      ...(numbers !== undefined && { numbers: checkNumbers(shape, numbers, result.numbers) }),
    }
    if (result.date !== seen.date || !areSameNumbers(result.numbers, seen.numbers)) throw new ConvexError({ code: 'RESULT_CHANGED' })
    const taken = date === undefined ? null : await resultOn(ctx, result.clientId, result.test, date)
    if (taken && taken._id !== id) throw new ConvexError({ code: 'DAY_TAKEN' })
    await ctx.db.patch('testResults', id, change)
    return null
  },
})

/** Deletes a result for good, and says whether it did. Nothing when it is gone already, or of someone else, which must look the same. */
export const remove = mutation({
  args: { id: v.id('testResults') },
  returns: v.boolean(),
  handler: async (ctx, { id }) => {
    await requireUser(ctx)
    if (!(await resultToChange(ctx, id))) return false
    await ctx.db.delete('testResults', id)
    return true
  },
})
