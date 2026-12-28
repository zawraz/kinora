import { vGoogleProfile } from '@convex-dev/auth/methods/google/server'
import { ConvexError, v } from 'convex/values'
import type { Doc } from './_generated/dataModel'
import { env, internalMutation, mutation, query, type QueryCtx } from './_generated/server'
import { isAdminProfile } from './model/admins'
import { activeCoaching } from './model/coachings'
import { DEFAULT_SCALE, vEffortScale, type EffortScale } from './model/effort'
import { vRole } from './model/roles'
import { currentUser, firstNameOf, requireCoach, requireUser } from './model/users'

// A union of one: each further sign-in method adds its own entry.
const vMethod = v.union(v.object({ name: v.literal('google'), profile: vGoogleProfile }))

/** Called by Convex Auth the first time it sees an account. */
export const createUser = internalMutation({
  args: { method: vMethod },
  returns: v.id('users'),
  handler: async (ctx, { method }) => await ctx.db.insert('users', { name: method.profile.name }),
})

/** Called by Convex Auth at every sign-in, the first one included. */
export const onSignIn = internalMutation({
  args: { method: vMethod, userId: v.id('users') },
  returns: v.null(),
  handler: async (ctx, { method, userId }) => {
    await ctx.db.patch('users', userId, {
      // Undefined removes the old ones, for someone who no longer has a first name or a picture.
      firstName: method.profile.givenName,
      picture: method.profile.picture,
      isAdmin: isAdminProfile(method.profile, env.ADMIN_EMAILS),
    })
    return null
  },
})

/** The scale the user sees effort in: a coach their own, a client the one of their current coach. */
async function effortScaleOf(ctx: QueryCtx, user: Doc<'users'>): Promise<EffortScale> {
  const coachId = user.role === 'client' ? (await activeCoaching(ctx, user._id))?.coachId : undefined
  const chooser = user.role === 'client' ? coachId && (await ctx.db.get('users', coachId)) : user
  return chooser?.effortScale ?? DEFAULT_SCALE
}

/** The signed-in user, or null when signed out. `role` is null until they choose one. */
export const me = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      id: v.id('users'),
      name: v.union(v.string(), v.null()),
      firstName: v.union(v.string(), v.null()),
      picture: v.union(v.string(), v.null()),
      role: v.union(vRole, v.null()),
      isAdmin: v.boolean(),
      effortScale: vEffortScale,
    }),
  ),
  handler: async (ctx) => {
    const user = await currentUser(ctx)
    return (
      user && {
        id: user._id,
        name: user.name ?? null,
        firstName: firstNameOf(user),
        picture: user.picture ?? null,
        role: user.role ?? null,
        isAdmin: user.isAdmin ?? false,
        effortScale: await effortScaleOf(ctx, user),
      }
    )
  },
})

/** Sets whether the signed-in user is a coach or a client. Only admins can change it afterwards. */
export const chooseRole = mutation({
  args: { role: vRole },
  returns: v.null(),
  handler: async (ctx, { role }) => {
    const user = await requireUser(ctx)
    if (user.role === role) return null
    if (user.role !== undefined && !user.isAdmin) throw new ConvexError({ code: 'ROLE_ALREADY_CHOSEN' })
    await ctx.db.patch('users', user._id, { role })
    return null
  },
})

/**
 * Sets how effort is shown to the signed-in coach and all their clients. Nothing else changes: targets
 * and ratings are kept in one scale; see convex/model/effort.ts.
 */
export const setEffortScale = mutation({
  args: { scale: vEffortScale },
  returns: v.null(),
  handler: async (ctx, { scale }) => {
    const coach = await requireCoach(ctx)
    await ctx.db.patch('users', coach._id, { effortScale: scale })
    return null
  },
})
