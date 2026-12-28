import { ConvexError } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { fromTenths, measurementToChange, toTenths } from './measurements'

/** The lightest and the heaviest a person can be entered as, in kilograms: anything else is a slip. */
export const MIN_WEIGHT = 20
export const MAX_WEIGHT = 500
/** The most entries on one graph: over 20 years of every day, and less than one answer can hold. */
export const MAX_GRAPH_ENTRIES = 8000

/** A client's entries, the newest day first. There is one a day at most. */
export const weightsOf = (ctx: QueryCtx, clientId: Id<'users'>, from: string | null = null) =>
  ctx.db
    .query('weights')
    .withIndex('by_clientId_and_date', (q) => {
      const ofClient = q.eq('clientId', clientId)
      return from === null ? ofClient : ofClient.gte('date', from)
    })
    .order('desc')

/** The entry of one day, if there is one. */
export const weightOn = (ctx: QueryCtx, clientId: Id<'users'>, date: string): Promise<Doc<'weights'> | null> =>
  ctx.db
    .query('weights')
    .withIndex('by_clientId_and_date', (q) => q.eq('clientId', clientId).eq('date', date))
    .unique()

/** The entry, for the client or their current coach to change; null for anyone else, as for none. */
export const weightToChange = async (ctx: QueryCtx, id: Id<'weights'>): Promise<Doc<'weights'> | null> =>
  await measurementToChange(ctx, await ctx.db.get('weights', id), 'changeMeasurements')

/** A weight in kilograms, as the tenths it is stored in. */
export function checkWeight(kg: number): number {
  const tenths = toTenths(kg, MIN_WEIGHT, MAX_WEIGHT)
  if (tenths === null) throw new ConvexError({ code: 'INVALID_WEIGHT' })
  return tenths
}

/** Refuses a day for the entry that is there, with its weight, to say it. */
export const dayTaken = (entry: Doc<'weights'>) => new ConvexError({ code: 'DAY_TAKEN', kg: fromTenths(entry.tenths) })
