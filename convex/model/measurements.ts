import { v, type Infer } from 'convex/values'
import type { Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { may, trainingClient, type ClientAccess, type TrainingAction } from './trainings'
import { authorOf, currentUser, vAuthorGone } from './users'

/*
 * What every measurement of a client's body has in common. They are the client's: the client and
 * whoever coaches them now both see and change all of them, as `changeMeasurements` in `MAY` says. Each
 * has one decimal and is stored as whole tenths, so that 82.4 stays 82.4.
 */

/** How far from a whole tenth a number may be: sums of tenths, such as 82.3 + 0.1, are a little off. */
const ALMOST = 1e-6

/** A number as whole tenths; null when it has more decimals or is outside the limits. */
export function toTenths(value: number, min: number, max: number): number | null {
  const tenths = Math.round(value * 10)
  const isExact = Math.abs(value * 10 - tenths) < ALMOST
  return isExact && tenths >= min * 10 && tenths <= max * 10 ? tenths : null
}

export const fromTenths = (tenths: number) => tenths / 10

/** Who entered a measurement, when it was a coach; null when it was the client. */
export const vAddedBy = v.union(
  v.null(),
  v.object({
    /** Whether it was the signed-in user. */
    isMe: v.boolean(),
    name: v.union(v.string(), v.null()),
    ...vAuthorGone,
  }),
)
export type AddedBy = Infer<typeof vAddedBy>

/** Tells who entered each measurement of a client; reads every coach once. */
export async function addedByFinder(ctx: QueryCtx, { client }: ClientAccess) {
  const viewerId = (await currentUser(ctx))?._id
  const coaches = new Map<Id<'users'>, Promise<AddedBy>>()
  const read = async (id: Id<'users'>): Promise<AddedBy> => ({
    isMe: id === viewerId,
    ...(await authorOf(ctx, id)),
  })
  return async (authorId: Id<'users'>): Promise<AddedBy> => {
    if (authorId === client._id) return null
    const coach = coaches.get(authorId) ?? read(authorId)
    coaches.set(authorId, coach)
    return await coach
  }
}

/**
 * The entry, for whoever may do `action` with it, the client or their current coach, whoever entered it. Null for one that
 * isn't there and for one of someone else, which must look the same.
 */
export async function measurementToChange<Entry extends { clientId: Id<'users'> }>(
  ctx: QueryCtx,
  entry: Entry | null,
  action: TrainingAction,
): Promise<Entry | null> {
  const access = entry && (await trainingClient(ctx, entry.clientId))
  return access && may(access.viewer, action) ? entry : null
}
