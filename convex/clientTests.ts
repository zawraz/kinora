import { ConvexError, v } from 'convex/values'
import { mutation } from './_generated/server'
import { areSameFields, checkTestFields, MAX_CLIENT_TESTS, testsOfClient, vTestFields } from './model/ownTests'
import { measurementToChange } from './model/measurements'
import { requireTrainingClient } from './model/trainings'
import { requireCoach } from './model/users'

// The copies of coaches' own tests that clients have. They are read with their results: `latest` in
// `convex/tests.ts`.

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
    if ((await testsOfClient(ctx, clientId)).length >= MAX_CLIENT_TESTS) throw new ConvexError({ code: 'TOO_MANY_TESTS' })
    return await ctx.db.insert('clientTests', { clientId, name: own.name, ...adjusted, authorId })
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
    const test = await measurementToChange(ctx, await ctx.db.get('clientTests', id), 'changeTests')
    if (!test) throw new ConvexError({ code: 'TEST_NOT_FOUND' })
    const adjusted = checkTestFields(fields)
    if (!areSameFields(test, seen)) throw new ConvexError({ code: 'TEST_CHANGED' })
    await ctx.db.patch('clientTests', id, adjusted)
    return null
  },
})
