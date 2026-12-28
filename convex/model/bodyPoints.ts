import { ConvexError } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { isOnFigure, roundedPlace, type BodyPlace } from './bodyPlaces'
import { checkText, may, trainingClient, type ClientAccess } from './trainings'
import { authorOf, currentUser, firstNameOf } from './users'

/** The most characters in a point's note. */
export const MAX_POINT_NOTE = 500
/** How many current points a client can have at once: more would cover the figure. Earlier ones have no limit. */
export const MAX_POINTS = 30

/** A client's current points, the newest first. */
export const currentPoints = (ctx: QueryCtx, clientId: Id<'users'>) =>
  ctx.db
    .query('bodyPoints')
    .withIndex('by_clientId_and_closedAt', (q) => q.eq('clientId', clientId).eq('closedAt', undefined))
    .order('desc')

/** The points that are no longer current, the last closed first. */
export const earlierPoints = (ctx: QueryCtx, clientId: Id<'users'>) =>
  ctx.db
    .query('bodyPoints')
    .withIndex('by_clientId_and_closedAt', (q) => q.eq('clientId', clientId).gt('closedAt', undefined))
    .order('desc')

/** Points as someone who may see them reads them, with who added each. */
export async function showPoints(ctx: QueryCtx, { client }: ClientAccess, points: Doc<'bodyPoints'>[]) {
  const authors = new Map<Id<'users'>, ReturnType<typeof authorOf>>()
  const read = async (id: Id<'users'>): ReturnType<typeof authorOf> => {
    // The coach sees the client under the name they gave them, so not the one in the Google account.
    if (id === client._id) return { name: firstNameOf({ name: client.name }) }
    return await authorOf(ctx, id)
  }
  const find = (id: Id<'users'>) => {
    const author = authors.get(id) ?? read(id)
    authors.set(id, author)
    return author
  }
  const viewerId = (await currentUser(ctx))?._id
  return await Promise.all(
    points.map(async ({ _id, _creationTime, place, note, authorId }) => {
      const { name: author, isAuthorGone } = await find(authorId)
      return { id: _id, place, note, at: _creationTime, isMine: authorId === viewerId, author, isAuthorGone }
    }),
  )
}

/**
 * The point, for the client or their current coach to change, whoever added it. Null for one that
 * isn't there and for one of someone else, which must look the same.
 */
export async function pointToChange(ctx: QueryCtx, id: Id<'bodyPoints'>): Promise<Doc<'bodyPoints'> | null> {
  const point = await ctx.db.get('bodyPoints', id)
  const access = point && (await trainingClient(ctx, point.clientId))
  return access && may(access.viewer, 'changePoints') ? point : null
}

/** Like `pointToChange`, but throws instead of giving null. */
export async function requirePoint(ctx: QueryCtx, id: Id<'bodyPoints'>): Promise<Doc<'bodyPoints'>> {
  const point = await pointToChange(ctx, id)
  if (!point) throw new ConvexError({ code: 'POINT_NOT_FOUND' })
  return point
}

/** Throws when the client has as many current points as they can. */
export async function requireRoomForPoint(ctx: QueryCtx, clientId: Id<'users'>): Promise<void> {
  const current = await currentPoints(ctx, clientId).take(MAX_POINTS)
  if (current.length >= MAX_POINTS) throw new ConvexError({ code: 'TOO_MANY_POINTS' })
}

export function checkPointNote(note: string): string {
  const trimmed = checkText(note, MAX_POINT_NOTE)
  if (!trimmed) throw new ConvexError({ code: 'POINT_EMPTY' })
  return trimmed
}

/** A place on the body, not beside it. */
export function checkPlace(place: BodyPlace): BodyPlace {
  const rounded = roundedPlace(place)
  if (!isOnFigure(rounded)) throw new ConvexError({ code: 'INVALID_PLACE' })
  return rounded
}
