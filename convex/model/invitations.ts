import { v, type Infer } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { activeCoaching, hasRoomForClient } from './coachings'

// 32 characters, none of them easily mistaken for another, so each random byte picks one evenly.
const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz123456789'
const CODE_LENGTH = 14

/** A code nobody can guess, short enough for a QR code that scans easily. */
export function newInvitationCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH))
  return Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('')
}

export async function invitationOf(ctx: QueryCtx, coachId: Id<'users'>): Promise<Doc<'invitations'> | null> {
  return await ctx.db
    .query('invitations')
    .withIndex('by_coachId', (q) => q.eq('coachId', coachId))
    .unique()
}

export async function invitationByCode(ctx: QueryCtx, code: string): Promise<Doc<'invitations'> | null> {
  return await ctx.db
    .query('invitations')
    .withIndex('by_code', (q) => q.eq('code', code))
    .unique()
}

/** What an invitation means for the person looking at it. Only `open` can be accepted. */
export const vInvitationStatus = v.union(
  v.literal('open'),
  /** They already train with this coach. */
  v.literal('joined'),
  /** They are a coach themselves. */
  v.literal('forClients'),
  /** They train with someone else. */
  v.literal('hasOtherCoach'),
  /** The coach's billing plan has no room for another client. */
  v.literal('coachIsFull'),
)
export type InvitationStatus = Infer<typeof vInvitationStatus>

/**
 * Admins may accept as coaches, and even their own invitation: that is how one account can try both
 * sides of the app.
 */
export async function invitationStatus(
  ctx: QueryCtx,
  coachId: Id<'users'>,
  viewer: Doc<'users'> | null,
): Promise<InvitationStatus> {
  if (viewer) {
    if (viewer.role === 'coach' && !viewer.isAdmin) return 'forClients'
    const coaching = await activeCoaching(ctx, viewer._id)
    if (coaching) return coaching.coachId === coachId ? 'joined' : 'hasOtherCoach'
  }
  return (await hasRoomForClient(ctx, coachId)) ? 'open' : 'coachIsFull'
}
