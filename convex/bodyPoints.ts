import { paginationOptsValidator, paginationResultValidator } from 'convex/server'
import { ConvexError, v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { isSamePlace, vBodyPlace } from './model/bodyPlaces'
import {
  checkPlace,
  checkPointNote,
  currentPoints,
  earlierPoints,
  MAX_POINTS,
  pointToChange,
  requirePoint,
  requireRoomForPoint,
  showPoints,
} from './model/bodyPoints'
import { activeCoaching } from './model/coachings'
import { clientOf, requireTrainingClient } from './model/trainings'
import { firstNameOf, requireUser, vAuthorGone } from './model/users'

const vPoint = v.object({
  id: v.id('bodyPoints'),
  place: vBodyPlace,
  note: v.string(),
  /** When it was added, in milliseconds. */
  at: v.number(),
  /** Whether the signed-in user added it. */
  isMine: v.boolean(),
  /** Who added it, as the signed-in user calls them; null without a name. */
  author: v.union(v.string(), v.null()),
  ...vAuthorGone,
})

/**
 * Whose points they are and the current ones, the newest first. Null for anyone but the client and
 * their current coach.
 */
export const ofClient = query({
  args: { clientId: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      id: v.id('users'),
      name: v.union(v.string(), v.null()),
      /** As the coach sees it, so not the one in the client's Google account. */
      firstName: v.union(v.string(), v.null()),
      /** Whether someone coaches the client now, and so sees the points too. */
      hasCoach: v.boolean(),
      current: v.array(vPoint),
      /** Whether there are any for `earlier` to give. */
      hasEarlier: v.boolean(),
    }),
  ),
  handler: async (ctx, { clientId }) => {
    const access = await clientOf(ctx, clientId)
    if (!access) return null
    const { _id: id, name } = access.client
    return {
      id,
      name: name ?? null,
      firstName: firstNameOf({ name }),
      hasCoach: (await activeCoaching(ctx, id)) !== null,
      current: await showPoints(ctx, access, await currentPoints(ctx, id).take(MAX_POINTS)),
      hasEarlier: (await earlierPoints(ctx, id).first()) !== null,
    }
  },
})

/** The points that are no longer current, the last closed first. Empty for the same people. */
export const earlier = query({
  args: { clientId: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    vPoint.extend({
      /** When it stopped being current, in milliseconds. */
      closedAt: v.number(),
    }),
  ),
  handler: async (ctx, { clientId, paginationOpts }) => {
    const access = await clientOf(ctx, clientId)
    if (!access) return { page: [], isDone: true, continueCursor: '' }
    const { page, ...rest } = await earlierPoints(ctx, access.client._id).paginate(paginationOpts)
    const shown = await showPoints(ctx, access, page)
    return { ...rest, page: shown.map((point, index) => ({ ...point, closedAt: page[index]!.closedAt ?? point.at })) }
  },
})

/** How many current points a client has; none for the same people. */
export const currentCount = query({
  args: { clientId: v.string() },
  returns: v.number(),
  handler: async (ctx, { clientId }) => {
    const access = await clientOf(ctx, clientId)
    return access ? (await currentPoints(ctx, access.client._id).take(MAX_POINTS)).length : 0
  },
})

/** One point as it is now, for the form that is open for it, also once closed. Null when it is gone, and for the same people. */
export const byId = query({
  args: { id: v.id('bodyPoints') },
  returns: v.union(v.null(), v.object({ place: vBodyPlace, note: v.string() })),
  handler: async (ctx, { id }) => {
    const point = await pointToChange(ctx, id)
    return point && { place: point.place, note: point.note }
  },
})

export const create = mutation({
  args: { clientId: v.id('users'), place: vBodyPlace, note: v.string() },
  returns: v.id('bodyPoints'),
  handler: async (ctx, { clientId, place, note }) => {
    await requireTrainingClient(ctx, clientId, 'changePoints')
    const { _id: authorId } = await requireUser(ctx)
    await requireRoomForPoint(ctx, clientId)
    return await ctx.db.insert('bodyPoints', { clientId, place: checkPlace(place), note: checkPointNote(note), authorId })
  },
})

/**
 * Changes only what is given, so that a form open for long doesn't undo what the other one changed
 * since. `seen` is the point as the person saw it: when what is given has changed since, it is refused,
 * so that nothing is replaced unseen. Also works on a point the other one has closed, so that nothing
 * typed is lost.
 */
export const update = mutation({
  args: {
    id: v.id('bodyPoints'),
    place: v.optional(vBodyPlace),
    note: v.optional(v.string()),
    seen: v.object({ place: vBodyPlace, note: v.string() }),
  },
  returns: v.null(),
  handler: async (ctx, { id, place, note, seen }) => {
    const point = await requirePoint(ctx, id)
    const change = {
      ...(place !== undefined && { place: checkPlace(place) }),
      ...(note !== undefined && { note: checkPointNote(note) }),
    }
    if ((change.place && !isSamePlace(point.place, seen.place)) || (change.note !== undefined && point.note !== seen.note)) {
      throw new ConvexError({ code: 'POINT_CHANGED' })
    }
    await ctx.db.patch('bodyPoints', id, change)
    return null
  },
})

/** Takes a point that is no longer current off the map, into the earlier ones. */
export const close = mutation({
  args: { id: v.id('bodyPoints') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const point = await requirePoint(ctx, id)
    if (point.closedAt === undefined) await ctx.db.patch('bodyPoints', id, { closedAt: Date.now() })
    return null
  },
})

/**
 * Deletes a point for good. Nothing when it is gone already, or of someone else, which must look the
 * same.
 */
export const remove = mutation({
  args: { id: v.id('bodyPoints') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    await requireUser(ctx)
    if (await pointToChange(ctx, id)) await ctx.db.delete('bodyPoints', id)
    return null
  },
})
