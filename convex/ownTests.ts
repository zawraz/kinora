import { ConvexError, v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { checkOwnTest, MAX_OWN_TESTS, testsOfCoach, vOwnTest } from './model/ownTests'
import { currentUser, requireCoach } from './model/users'

/** The signed-in coach's own tests, the oldest first; empty for anyone else. */
export const list = query({
  args: {},
  returns: v.array(vOwnTest.extend({ id: v.id('ownTests') })),
  handler: async (ctx) => {
    const user = await currentUser(ctx)
    if (user?.role !== 'coach') return []
    return (await testsOfCoach(ctx, user._id)).map(({ _id: id, _creationTime, coachId, ...test }) => ({ id, ...test }))
  },
})

/** Keeps a new test with the coach's own. No client sees it until it is added to them. */
export const create = mutation({
  args: { fields: vOwnTest },
  returns: v.id('ownTests'),
  handler: async (ctx, { fields }) => {
    const { _id: coachId } = await requireCoach(ctx)
    const test = checkOwnTest(fields)
    if ((await testsOfCoach(ctx, coachId)).length >= MAX_OWN_TESTS) throw new ConvexError({ code: 'TOO_MANY_TESTS' })
    return await ctx.db.insert('ownTests', { coachId, ...test })
  },
})
