import { ConvexError, v, type Infer } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { checkEnteredDate } from './dates'
import { checkText, clientOfCoach, may, trainingClient } from './trainings'
import { currentUser } from './users'

/** What a visit was, the first one chosen in a new entry. */
export const vVisitKind = v.union(v.literal('consultation'), v.literal('massage'))
export type VisitKind = Infer<typeof vVisitKind>
export const VISIT_KINDS: readonly VisitKind[] = vVisitKind.members.map((member) => member.value)

/** What a coach enters. */
export const vVisitFields = v.object({
  date: v.string(),
  kind: vVisitKind,
  /** What was done. */
  done: v.string(),
  /** For next time; may be empty. */
  next: v.string(),
  isPublic: v.boolean(),
})
export type VisitFields = Infer<typeof vVisitFields>

/** The most characters in "What was done", and in "For next time". */
export const MAX_VISIT_TEXT = 1000

/** What a client gets of a visit, and what the card with the last one shows. */
export const vPublicPart = v.object({ date: v.string(), kind: vVisitKind, done: v.string() })
export const publicPart = ({ date, kind, done }: Doc<'visits'>): Infer<typeof vPublicPart> => ({ date, kind, done })

/**
 * The visits the signed-in coach has written down for a client, the newest first, while they coach
 * them; null for anyone else. Those of another coach are never among them.
 */
export async function writtenVisits(ctx: QueryCtx, clientId: string) {
  const user = await currentUser(ctx)
  const access = await clientOfCoach(ctx, clientId)
  if (!user || !access) return null
  return ctx.db
    .query('visits')
    .withIndex('by_coachId_and_clientId_and_date', (q) => q.eq('coachId', user._id).eq('clientId', access.client._id))
    .order('desc')
}

/**
 * The public visits of the signed-in client, the newest first, whichever coach wrote them; null for
 * anyone else. The index has the private ones apart, so they are not even read.
 */
export async function sharedVisits(ctx: QueryCtx) {
  const user = await currentUser(ctx)
  if (user?.role !== 'client') return null
  return ctx.db
    .query('visits')
    .withIndex('by_clientId_and_isPublic_and_date', (q) => q.eq('clientId', user._id).eq('isPublic', true))
    .order('desc')
}

/**
 * Whether the signed-in user wrote the visit and still coaches the client, so may change it. For
 * everyone else it is the same as a visit that isn't there, so that no one learns of a private one.
 */
export async function mayChangeVisit(ctx: QueryCtx, id: Id<'visits'>): Promise<boolean> {
  const user = await currentUser(ctx)
  const visit = await ctx.db.get('visits', id)
  if (!visit || visit.coachId !== user?._id) return false
  const access = await trainingClient(ctx, visit.clientId)
  return access !== null && may(access.viewer, 'changeVisits')
}

/** Throws unless `mayChangeVisit`. */
export async function requireVisit(ctx: QueryCtx, id: Id<'visits'>): Promise<void> {
  if (!(await mayChangeVisit(ctx, id))) throw new ConvexError({ code: 'VISIT_NOT_FOUND' })
}

export function checkDone(text: string): string {
  const trimmed = checkText(text, MAX_VISIT_TEXT)
  if (!trimmed) throw new ConvexError({ code: 'VISIT_EMPTY' })
  return trimmed
}

/** Undefined when there is nothing for next time. */
export const checkNext = (text: string): string | undefined => checkText(text, MAX_VISIT_TEXT) || undefined

/** How far ahead of UTC a day can begin. */
const EARLIEST_ZONE_MS = 14 * 60 * 60 * 1000

/** A day that has come at least somewhere: where the coach is, only their own clock knows. */
export function checkVisitDate(date: string): string {
  const latest = new Date(Date.now() + EARLIEST_ZONE_MS).toISOString().slice(0, 10)
  if (checkEnteredDate(date) > latest) throw new ConvexError({ code: 'INVALID_DATE' })
  return date
}
