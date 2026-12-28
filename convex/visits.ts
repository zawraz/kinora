import { paginationOptsValidator, paginationResultValidator } from 'convex/server'
import { v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { checkPastDate } from './model/dates'
import { clientOfCoach, requireTrainingClient } from './model/trainings'
import { firstNameOf, requireUser } from './model/users'
import {
  checkDone,
  checkNext,
  mayChangeVisit,
  publicPart,
  requireVisit,
  sharedVisits,
  vPublicPart,
  vVisitFields,
  writtenVisits,
} from './model/visits'

/*
 * The coach and the client have queries of their own, so that what is private can't get into the
 * client's by mistake: `mine` and `myLast` are all a client is ever told.
 */

const NO_PAGE = { page: [], isDone: true, continueCursor: '' }

/** Whose visits they are. Null for anyone but the client's current coach. */
export const about = query({
  args: { clientId: v.string() },
  returns: v.union(
    v.null(),
    v.object({ id: v.id('users'), name: v.union(v.string(), v.null()), firstName: v.union(v.string(), v.null()) }),
  ),
  handler: async (ctx, { clientId }) => {
    const access = await clientOfCoach(ctx, clientId)
    if (!access) return null
    const { _id: id, name } = access.client
    // The first name as the coach sees it, so not the one in the client's Google account.
    return { id, name: name ?? null, firstName: firstNameOf({ name }) }
  },
})

/** What the signed-in coach has written down about a client's visits, the newest first. Empty for anyone else. */
export const ofClient = query({
  args: { clientId: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    vVisitFields.extend({
      id: v.id('visits'),
      /** When it was written down, in milliseconds. */
      at: v.number(),
    }),
  ),
  handler: async (ctx, { clientId, paginationOpts }) => {
    const visits = await writtenVisits(ctx, clientId)
    if (!visits) return NO_PAGE
    const { page, ...rest } = await visits.paginate(paginationOpts)
    return {
      ...rest,
      page: page.map((visit) => ({
        ...publicPart(visit),
        id: visit._id,
        next: visit.next ?? '',
        isPublic: visit.isPublic,
        at: visit._creationTime,
      })),
    }
  },
})

/** The newest of the visits `ofClient` gives, private or public. */
export const last = query({
  args: { clientId: v.string() },
  returns: v.union(v.null(), vPublicPart),
  handler: async (ctx, { clientId }) => {
    const visit = await (await writtenVisits(ctx, clientId))?.first()
    return visit ? publicPart(visit) : null
  },
})

/** The signed-in client's public visits, the newest first. Empty for anyone else. */
export const mine = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(vPublicPart.extend({ id: v.id('visits') })),
  handler: async (ctx, { paginationOpts }) => {
    const visits = await sharedVisits(ctx)
    if (!visits) return NO_PAGE
    const { page, ...rest } = await visits.paginate(paginationOpts)
    return { ...rest, page: page.map((visit) => ({ ...publicPart(visit), id: visit._id })) }
  },
})

/** The newest of the visits `mine` gives. */
export const myLast = query({
  args: {},
  returns: v.union(v.null(), vPublicPart),
  handler: async (ctx) => {
    const visit = await (await sharedVisits(ctx))?.first()
    return visit ? publicPart(visit) : null
  },
})

export const create = mutation({
  args: { clientId: v.id('users'), ...vVisitFields.fields },
  returns: v.id('visits'),
  handler: async (ctx, { clientId, date, kind, done, next, isPublic }) => {
    await requireTrainingClient(ctx, clientId, 'changeVisits')
    const { _id: coachId } = await requireUser(ctx)
    return await ctx.db.insert('visits', {
      clientId,
      coachId,
      date: checkPastDate(date),
      kind,
      done: checkDone(done),
      next: checkNext(next),
      isPublic,
    })
  },
})

/** Changes only what is given, so that a form open for long doesn't make public what was made private since. */
export const update = mutation({
  args: { id: v.id('visits'), ...vVisitFields.partial().fields },
  returns: v.null(),
  handler: async (ctx, { id, date, kind, done, next, isPublic }) => {
    await requireVisit(ctx, id)
    await ctx.db.patch('visits', id, {
      ...(date !== undefined && { date: checkPastDate(date) }),
      ...(kind !== undefined && { kind }),
      ...(done !== undefined && { done: checkDone(done) }),
      ...(next !== undefined && { next: checkNext(next) }),
      ...(isPublic !== undefined && { isPublic }),
    })
    return null
  },
})

/** Deletes a visit for good. Nothing when it is gone already, or of another coach, which must look the same. */
export const remove = mutation({
  args: { id: v.id('visits') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    await requireUser(ctx)
    if (await mayChangeVisit(ctx, id)) await ctx.db.delete('visits', id)
    return null
  },
})
