import { ConvexError, v } from 'convex/values'
import type { Id } from './_generated/dataModel'
import { mutation, query, type QueryCtx } from './_generated/server'
import { favoriteOf } from './model/favorites'
import { vLibraryTraits } from './model/library'
import { checkOwn, MAX_OWN, requireOwn, visibleOwn, vOwnFields } from './model/ownExercises'
import { currentUser, requireCoach } from './model/users'

const activeOwn = (ctx: QueryCtx, coachId: Id<'users'>) =>
  ctx.db
    .query('ownExercises')
    .withIndex('by_coachId_and_endedAt', (q) => q.eq('coachId', coachId).eq('endedAt', undefined))
    .take(MAX_OWN)

/** The signed-in coach's own exercises, without how to do them; empty for anyone else. */
export const list = query({
  args: {},
  returns: v.array(vLibraryTraits.extend({ id: v.id('ownExercises') })),
  handler: async (ctx) => {
    const user = await currentUser(ctx)
    if (user?.role !== 'coach') return []
    const exercises = await activeOwn(ctx, user._id)
    return exercises.map(({ _id, _creationTime, coachId, endedAt, instructions, images, videos, ...traits }) => ({
      id: _id,
      ...traits,
    }))
  },
})

/** One exercise in full; null unless the signed-in user is its coach or that coach's client. */
export const get = query({
  args: { id: v.id('ownExercises') },
  returns: v.union(v.null(), vOwnFields),
  handler: async (ctx, { id }) => {
    const own = await visibleOwn(ctx, id)
    if (!own) return null
    const { _id, _creationTime, coachId, endedAt, ...fields } = own
    return fields
  },
})

export const create = mutation({
  args: { fields: vOwnFields },
  returns: v.id('ownExercises'),
  handler: async (ctx, { fields }) => {
    const { _id: coachId } = await requireCoach(ctx)
    if ((await activeOwn(ctx, coachId)).length >= MAX_OWN) throw new ConvexError({ code: 'TOO_MANY_EXERCISES' })
    return await ctx.db.insert('ownExercises', { coachId, ...checkOwn(fields) })
  },
})

/** Changes the exercise, and so every plan that uses it. */
export const update = mutation({
  args: { id: v.id('ownExercises'), fields: vOwnFields },
  returns: v.null(),
  handler: async (ctx, { id, fields }) => {
    await requireOwn(ctx, id)
    await ctx.db.patch('ownExercises', id, checkOwn(fields))
    return null
  },
})

/** Deletes the exercise from the coach's pool. Plans that use it show that it is gone; results stay. */
export const remove = mutation({
  args: { id: v.id('ownExercises') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    await requireOwn(ctx, id)
    await ctx.db.patch('ownExercises', id, { endedAt: Date.now() })
    const favorite = await favoriteOf(ctx, (await requireCoach(ctx))._id, id)
    if (favorite) await ctx.db.delete('favorites', favorite._id)
    return null
  },
})
