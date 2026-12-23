import { getAuthUserId } from '@convex-dev/auth/server'
import { ConvexError } from 'convex/values'
import type { Doc } from '../_generated/dataModel'
import type { MutationCtx, QueryCtx } from '../_generated/server'

/** The signed-in user, or null. */
export async function currentUser(ctx: QueryCtx): Promise<Doc<'users'> | null> {
  const userId = await getAuthUserId(ctx)
  return userId === null ? null : await ctx.db.get('users', userId)
}

/**
 * The first name in the Google account. Without one, or until the next sign-in of someone from before
 * it was saved, the first word of the full name.
 */
export function firstNameOf({ firstName, name }: Pick<Doc<'users'>, 'firstName' | 'name'>): string | null {
  return firstName?.trim() || name?.trim().split(/\s+/)[0] || null
}

/** The signed-in user; throws when there is none. */
export async function requireUser(ctx: QueryCtx | MutationCtx): Promise<Doc<'users'>> {
  const user = await currentUser(ctx)
  if (user === null) throw new ConvexError({ code: 'NOT_SIGNED_IN' })
  return user
}

/** The signed-in coach; throws for anyone else. */
export async function requireCoach(ctx: QueryCtx | MutationCtx): Promise<Doc<'users'>> {
  const user = await requireUser(ctx)
  if (user.role !== 'coach') throw new ConvexError({ code: 'NOT_A_COACH' })
  return user
}
