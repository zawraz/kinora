import { ConvexError, v } from 'convex/values'
import type { Id } from './_generated/dataModel'
import { mutation, query, type QueryCtx } from './_generated/server'
import { areSameFields, checkTestFields, MAX_CLIENT_TESTS, shownTest, testsOfClient, testsTakenOff, vShownTest, vTestFields } from './model/ownTests'
import { measurementToChange } from './model/measurements'
import { resultsOf } from './model/tests'
import { clientOfCoach, requireTrainingClient } from './model/trainings'
import { currentUser, requireCoach } from './model/users'

// The copies of coaches' own tests that clients have. They are read with their results: `latest` in
// `convex/tests.ts`.

/** The test, when the signed-in user is the coach who may change it now; else null. */
const testToChange = async (ctx: QueryCtx, id: Id<'clientTests'>) =>
  await measurementToChange(ctx, await ctx.db.get('clientTests', id), 'changeTests')

const checkRoom = async (ctx: QueryCtx, clientId: Id<'users'>) => {
  if ((await testsOfClient(ctx, clientId)).length >= MAX_CLIENT_TESTS) throw new ConvexError({ code: 'TOO_MANY_TESTS' })
}

/** The tests taken off a client, for their coach to bring back, the last one first; empty for anyone else. */
export const takenOff = query({
  args: { clientId: v.string() },
  returns: v.array(vShownTest.extend({ id: v.id('clientTests') })),
  handler: async (ctx, { clientId }) => {
    const access = await clientOfCoach(ctx, clientId)
    if (!access) return []
    const viewerId = (await currentUser(ctx))?._id
    return (await testsTakenOff(ctx, access.client._id)).map((test) => ({ id: test._id, ...shownTest(test, viewerId) }))
  },
})

/** Gives a client one of the coach's own tests, as adjusted for them. The coach's stays as it is. */
export const add = mutation({
  args: { clientId: v.id('users'), ownId: v.id('ownTests'), fields: vTestFields },
  returns: v.id('clientTests'),
  handler: async (ctx, { clientId, ownId, fields }) => {
    await requireTrainingClient(ctx, clientId, 'changeTests')
    const { _id: authorId } = await requireCoach(ctx)
    const own = await ctx.db.get('ownTests', ownId)
    if (own?.coachId !== authorId) throw new ConvexError({ code: 'TEST_NOT_FOUND' })
    const adjusted = checkTestFields(fields)
    await checkRoom(ctx, clientId)
    return await ctx.db.insert('clientTests', { clientId, ...adjusted, authorId })
  },
})

/**
 * Adjusts a client's test; results it has already stay as they are. `seen` is the test as the coach saw
 * it: one that has changed since is refused.
 */
export const update = mutation({
  args: { id: v.id('clientTests'), fields: vTestFields, seen: vTestFields },
  returns: v.null(),
  handler: async (ctx, { id, fields, seen }) => {
    const test = await testToChange(ctx, id)
    if (!test || test.takenOffAt !== undefined) throw new ConvexError({ code: 'TEST_NOT_FOUND' })
    const adjusted = checkTestFields(fields)
    if (!areSameFields(test, seen)) throw new ConvexError({ code: 'TEST_CHANGED' })
    await ctx.db.patch('clientTests', id, adjusted)
    return null
  },
})

/**
 * Takes a test off a client. One with results is only hidden, with them, until it is brought back; one
 * without any is deleted. Nothing when it is gone already, or not of the coach's client.
 */
export const remove = mutation({
  args: { id: v.id('clientTests') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const test = await testToChange(ctx, id)
    if (!test || test.takenOffAt !== undefined) return null
    if (await resultsOf(ctx, test.clientId, id).first()) await ctx.db.patch('clientTests', id, { takenOffAt: Date.now() })
    else await ctx.db.delete('clientTests', id)
    return null
  },
})

/** Brings back a test that was taken off, adjusted, with all its results. `seen` is the same as in `update`. */
export const restore = mutation({
  args: { id: v.id('clientTests'), fields: vTestFields, seen: vTestFields },
  returns: v.null(),
  handler: async (ctx, { id, fields, seen }) => {
    const test = await testToChange(ctx, id)
    if (test?.takenOffAt === undefined) throw new ConvexError({ code: 'TEST_NOT_FOUND' })
    const adjusted = checkTestFields(fields)
    if (!areSameFields(test, seen)) throw new ConvexError({ code: 'TEST_CHANGED' })
    await checkRoom(ctx, test.clientId)
    await ctx.db.patch('clientTests', id, { ...adjusted, takenOffAt: undefined })
    return null
  },
})
