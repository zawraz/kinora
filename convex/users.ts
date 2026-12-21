import { vGoogleProfile } from '@convex-dev/auth/methods/google/server'
import { ConvexError, v } from 'convex/values'
import { internalMutation, mutation, query } from './_generated/server'
import { vRole } from './model/roles'
import { currentUser, requireUser } from './model/users'

/** Called by Convex Auth the first time it sees an account. */
export const createUser = internalMutation({
  args: {
    // A union of one: each further sign-in method adds its own entry.
    method: v.union(v.object({ name: v.literal('google'), profile: vGoogleProfile })),
  },
  returns: v.id('users'),
  handler: async (ctx, { method }) => await ctx.db.insert('users', { name: method.profile.name }),
})

/** The signed-in user, or null when signed out. `role` is null until they choose one. */
export const me = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      id: v.id('users'),
      name: v.union(v.string(), v.null()),
      role: v.union(vRole, v.null()),
    }),
  ),
  handler: async (ctx) => {
    const user = await currentUser(ctx)
    return user && { id: user._id, name: user.name ?? null, role: user.role ?? null }
  },
})

/** Sets whether the signed-in user is a coach or a client. It can't be changed afterwards. */
export const chooseRole = mutation({
  args: { role: vRole },
  returns: v.null(),
  handler: async (ctx, { role }) => {
    const user = await requireUser(ctx)
    if (user.role === role) return null
    if (user.role !== undefined) throw new ConvexError({ code: 'ROLE_ALREADY_CHOSEN' })
    await ctx.db.patch('users', user._id, { role })
    return null
  },
})
