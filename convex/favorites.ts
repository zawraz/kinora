import { ConvexError, v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { favoriteOf } from './model/favorites'
import { requireOwn } from './model/ownExercises'
import { currentUser, requireCoach } from './model/users'

/** More than the library and a coach's own exercises together. */
const MAX_FAVORITES = 2500

const vExerciseId = v.union(v.id('library'), v.id('ownExercises'))

/** The ids of the signed-in coach's favorite exercises, from the library and their own. */
export const list = query({
  args: {},
  returns: v.array(vExerciseId),
  handler: async (ctx) => {
    const user = await currentUser(ctx)
    if (user?.role !== 'coach') return []
    const favorites = await ctx.db
      .query('favorites')
      .withIndex('by_coachId_and_exerciseId', (q) => q.eq('coachId', user._id))
      .take(MAX_FAVORITES)
    return favorites.map(({ exerciseId }) => exerciseId)
  },
})

/** Marks an exercise as the signed-in coach's favorite, or takes the mark off. */
export const set = mutation({
  args: { exerciseId: vExerciseId, isFavorite: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { exerciseId, isFavorite }) => {
    const { _id: coachId } = await requireCoach(ctx)
    const existing = await favoriteOf(ctx, coachId, exerciseId)
    if (!isFavorite) {
      if (existing) await ctx.db.delete('favorites', existing._id)
      return null
    }
    if (existing) return null
    const ownId = ctx.db.normalizeId('ownExercises', exerciseId)
    if (ownId) {
      await requireOwn(ctx, ownId)
    } else {
      const libraryId = ctx.db.normalizeId('library', exerciseId)
      if (!libraryId || !(await ctx.db.get('library', libraryId))) throw new ConvexError({ code: 'EXERCISE_NOT_FOUND' })
    }
    await ctx.db.insert('favorites', { coachId, exerciseId })
    return null
  },
})
