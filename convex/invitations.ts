import { ConvexError, v } from 'convex/values'
import { mutation, query } from './_generated/server'
import {
  invitationByCode,
  invitationOf,
  invitationStatus,
  newInvitationCode,
  vInvitationStatus,
} from './model/invitations'
import { activeProgram } from './model/programs'
import { discardUnsaved } from './model/unsaved'
import { currentUser, requireCoach, requireUser } from './model/users'

/** The signed-in coach's invitation code; null before the first one is made. */
export const mine = query({
  args: {},
  returns: v.union(v.null(), v.string()),
  handler: async (ctx) => {
    const user = await currentUser(ctx)
    if (user?.role !== 'coach') return null
    return (await invitationOf(ctx, user._id))?.code ?? null
  },
})

/** Makes the signed-in coach's invitation, unless they have one. */
export const create = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const coach = await requireCoach(ctx)
    if (await invitationOf(ctx, coach._id)) return null
    await ctx.db.insert('invitations', { coachId: coach._id, code: newInvitationCode() })
    return null
  },
})

/** Gives the signed-in coach's invitation a new code. The old link and QR code stop working. */
export const replace = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const coach = await requireCoach(ctx)
    const invitation = await invitationOf(ctx, coach._id)
    if (!invitation) throw new ConvexError({ code: 'INVITATION_NOT_FOUND' })
    await ctx.db.patch('invitations', invitation._id, { code: newInvitationCode() })
    return null
  },
})

/** An invitation as whoever opened it sees it, signed in or not; null when the code is not valid. */
export const open = query({
  args: { code: v.string() },
  returns: v.union(v.null(), v.object({ coachName: v.union(v.string(), v.null()), status: vInvitationStatus })),
  handler: async (ctx, { code }) => {
    const invitation = await invitationByCode(ctx, code)
    const coach = invitation && (await ctx.db.get('users', invitation.coachId))
    if (!coach) return null
    return {
      coachName: coach.name ?? null,
      status: await invitationStatus(ctx, coach._id, await currentUser(ctx)),
    }
  },
})

/** Makes the signed-in user a client of the coach who invited them. */
export const accept = mutation({
  args: { code: v.string() },
  returns: v.null(),
  handler: async (ctx, { code }) => {
    const user = await requireUser(ctx)
    const invitation = await invitationByCode(ctx, code)
    if (!invitation) throw new ConvexError({ code: 'INVITATION_NOT_FOUND' })
    const status = await invitationStatus(ctx, invitation.coachId, user)
    if (status === 'joined') return null
    if (status !== 'open') throw new ConvexError({ code: 'INVITATION_NOT_OPEN', status })
    // New users skip the choice of role: the invitation answers it.
    if (user.role !== 'client') await ctx.db.patch('users', user._id, { role: 'client' })
    await ctx.db.insert('coachings', { coachId: invitation.coachId, clientId: user._id })
    // What the coach before this one never saved is nobody's any more.
    const program = await activeProgram(ctx, user._id)
    if (program?.unsaved) await discardUnsaved(ctx, program._id)
    return null
  },
})
