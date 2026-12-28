import { ConvexError, v, type Infer } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { fromTenths, measurementToChange, toTenths } from './measurements'

/** What is measured on the body, in the order it is asked for. The arm, the thigh and the calf are always the right ones. */
export const MEASURES = ['chest', 'shoulders', 'arm', 'waist', 'hips', 'thigh', 'calf'] as const
export type Measure = (typeof MEASURES)[number]

/** A number for each measure. One that was skipped is missing: no old value ever stands in for it. */
export const vSizes = v.object({
  chest: v.optional(v.number()),
  shoulders: v.optional(v.number()),
  arm: v.optional(v.number()),
  waist: v.optional(v.number()),
  hips: v.optional(v.number()),
  thigh: v.optional(v.number()),
  calf: v.optional(v.number()),
})
/** In centimetres; the same shape is stored in tenths of one. */
export type Sizes = Infer<typeof vSizes>

/** The smallest and the largest any of them can be entered as, in centimetres: anything else is a slip. */
export const MIN_SIZE = 10
export const MAX_SIZE = 300
/** The most entries on one graph: over 20 years of every day, and less than one answer can hold. */
export const MAX_SIZES_ON_GRAPH = 8000
/**
 * How many of the oldest entries are searched for the first ones, when there are more than that. A
 * measure first taken only after so many, but before the newest, begins with its first value among the newest.
 */
const MAX_FIRST_READ = 1000

const mapSizes = (sizes: Sizes, change: (size: number) => number): Sizes =>
  Object.fromEntries(MEASURES.flatMap((measure) => (sizes[measure] === undefined ? [] : [[measure, change(sizes[measure])]])))

/** What is stored, in centimetres. */
export const inCentimetres = (tenths: Sizes): Sizes => mapSizes(tenths, fromTenths)

export const countSizes = (sizes: Sizes): number => MEASURES.filter((measure) => sizes[measure] !== undefined).length

/** Whether two entries have the same measures with the same numbers. */
export const areSameSizes = (a: Sizes, b: Sizes): boolean => MEASURES.every((measure) => a[measure] === b[measure])

/** Whether a number of centimetres can be entered. */
export const isSize = (size: number): boolean => toTenths(size, MIN_SIZE, MAX_SIZE) !== null

/** What someone enters, as the tenths it is stored in; at least one measure. */
export function checkSizes(sizes: Sizes): Sizes {
  if (countSizes(sizes) === 0) throw new ConvexError({ code: 'SIZES_EMPTY' })
  return mapSizes(sizes, (size) => {
    const tenths = toTenths(size, MIN_SIZE, MAX_SIZE)
    if (tenths === null) throw new ConvexError({ code: 'INVALID_SIZE' })
    return tenths
  })
}

/** A client's entries by the day. There is one a day at most. */
export const sizesOf = (ctx: QueryCtx, clientId: Id<'users'>, order: 'asc' | 'desc' = 'desc') =>
  ctx.db
    .query('sizes')
    .withIndex('by_clientId_and_date', (q) => q.eq('clientId', clientId))
    .order(order)

/** The entry of one day, if there is one. */
export const sizesOn = (ctx: QueryCtx, clientId: Id<'users'>, date: string): Promise<Doc<'sizes'> | null> =>
  ctx.db
    .query('sizes')
    .withIndex('by_clientId_and_date', (q) => q.eq('clientId', clientId).eq('date', date))
    .unique()

/** The entry, for the client or their current coach to change; null for anyone else, as for none. */
export const sizesToChange = async (ctx: QueryCtx, id: Id<'sizes'>): Promise<Doc<'sizes'> | null> =>
  await measurementToChange(ctx, await ctx.db.get('sizes', id), 'changeMeasurements')

/** Refuses a day for the entry that is there, with how much is in it, to say it. */
export const dayHasSizes = (entry: Doc<'sizes'>) => new ConvexError({ code: 'DAY_TAKEN', count: countSizes(entry.tenths) })

export type SizesPoint = { day: string; sizes: Sizes }

/**
 * The entries for the graph, the oldest first. When there are more than fit, they are the newest,
 * and before them the first value of each measure, on its own day: every line begins with it.
 */
export async function graphOf(ctx: QueryCtx, clientId: Id<'users'>): Promise<{ points: SizesPoint[]; isAll: boolean }> {
  const found = await sizesOf(ctx, clientId).take(MAX_SIZES_ON_GRAPH + 1)
  const points = found
    .slice(0, MAX_SIZES_ON_GRAPH)
    .reverse()
    .map(({ date, tenths }) => ({ day: date, sizes: inCentimetres(tenths) }))
  if (found.length <= MAX_SIZES_ON_GRAPH) return { points, isAll: true }

  const missing = new Set<Measure>(MEASURES)
  const firsts: SizesPoint[] = []
  for (const { date, tenths } of await sizesOf(ctx, clientId, 'asc').take(MAX_FIRST_READ)) {
    if (missing.size === 0 || date >= points[0]!.day) break
    const sizes: Sizes = {}
    for (const measure of missing) {
      if (tenths[measure] === undefined) continue
      sizes[measure] = fromTenths(tenths[measure])
      missing.delete(measure)
    }
    if (countSizes(sizes) > 0) firsts.push({ day: date, sizes })
  }
  return { points: [...firsts, ...points], isAll: false }
}
