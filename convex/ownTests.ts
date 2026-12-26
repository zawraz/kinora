import { ConvexError, v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { areSameFields, checkTestFields, MAX_OWN_TESTS, testsOfCoach, vTestFields } from './model/ownTests'
import { currentUser, requireCoach } from './model/users'

/** The signed-in coach's own tests, the oldest first; empty for anyone else. */
export const list = query({
  args: {},
  returns: v.array(vTestFields.extend({ id: v.id('ownTests') })),
  handler: async (ctx) => {
    const user = await currentUser(ctx)
    if (user?.role !== 'coach') return []
    return (await testsOfCoach(ctx, user._id)).map(({ _id: id, _creationTime, coachId, ...test }) => ({ id, ...test }))
  },
})

/** Keeps a new test with the coach's own. No client sees it until it is added to them. */
export const create = mutation({
  args: { fields: vTestFields },
  returns: v.id('ownTests'),
  handler: async (ctx, { fields }) => {
    const { _id: coachId } = await requireCoach(ctx)
    const test = checkTestFields(fields)
    if ((await testsOfCoach(ctx, coachId)).length >= MAX_OWN_TESTS) throw new ConvexError({ code: 'TOO_MANY_TESTS' })
    return await ctx.db.insert('ownTests', { coachId, ...test })
  },
})

/**
 * Changes one of the coach's own tests; the copies clients have stay as they are. `seen` is the test as
 * the coach saw it: one that has changed since is refused.
 */
export const update = mutation({
  args: { id: v.id('ownTests'), fields: vTestFields, seen: vTestFields },
  returns: v.null(),
  handler: async (ctx, { id, fields, seen }) => {
    const { _id: coachId } = await requireCoach(ctx)
    const own = await ctx.db.get('ownTests', id)
    if (own?.coachId !== coachId) throw new ConvexError({ code: 'TEST_NOT_FOUND' })
    const test = checkTestFields(fields)
    if (!areSameFields(own, seen)) throw new ConvexError({ code: 'TEST_CHANGED' })
    await ctx.db.patch('ownTests', id, test)
    return null
  },
})

/** Deletes one of the coach's own tests; the copies stay. Nothing when it is gone already, or another coach's. */
export const remove = mutation({
  args: { id: v.id('ownTests') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const { _id: coachId } = await requireCoach(ctx)
    if ((await ctx.db.get('ownTests', id))?.coachId === coachId) await ctx.db.delete('ownTests', id)
    return null
  },
})
