import { v } from 'convex/values'
import { internal } from './_generated/api'
import { internalAction, internalMutation, query } from './_generated/server'
import { fromSource, SOURCE_DATA, vGuide, vLibraryFields, vLibraryTraits } from './model/library'

/** The dataset has about 900. */
const MAX_LIBRARY = 2000
const BATCH = 100

/**
 * Every exercise, by name, without how to do it. The app searches and filters the list itself, so
 * typing never waits for the server. It is public data and doesn't look at who asks, so that Convex
 * can answer everyone from one cached result.
 */
export const list = query({
  args: {},
  returns: v.array(vLibraryTraits.extend({ id: v.id('library') })),
  handler: async (ctx) => {
    const exercises = await ctx.db.query('library').withIndex('by_name').take(MAX_LIBRARY)
    return exercises.map(({ _id, name, primary, secondary, equipment, mechanic, force, level, category }) => ({
      id: _id,
      name,
      primary,
      secondary,
      equipment,
      mechanic,
      force,
      level,
      category,
    }))
  },
})

export const guide = query({
  args: { id: v.id('library') },
  returns: v.union(v.null(), vGuide),
  handler: async (ctx, { id }) => {
    const exercise = await ctx.db.get('library', id)
    return exercise && { instructions: exercise.instructions, images: exercise.images }
  },
})

/** Fills the library from the dataset. Running it again updates what changed and adds what is new. */
export const importAll = internalAction({
  args: {},
  returns: v.object({ total: v.number(), changed: v.number() }),
  handler: async (ctx): Promise<{ total: number; changed: number }> => {
    const response = await fetch(SOURCE_DATA, { signal: AbortSignal.timeout(60_000) })
    if (!response.ok) throw new Error(`The dataset answered ${response.status}`)
    const source = (await response.json()) as Parameters<typeof fromSource>[0][]
    const exercises = source.map(fromSource)
    let changed = 0
    for (let from = 0; from < exercises.length; from += BATCH) {
      changed += await ctx.runMutation(internal.library.save, { exercises: exercises.slice(from, from + BATCH) })
    }
    return { total: exercises.length, changed }
  },
})

/** Adds or updates exercises, and tells how many differed. Ids never change: trainings point at them. */
export const save = internalMutation({
  args: { exercises: v.array(vLibraryFields) },
  returns: v.number(),
  handler: async (ctx, { exercises }) => {
    let changed = 0
    for (const fields of exercises) {
      const existing = await ctx.db
        .query('library')
        .withIndex('by_sourceId', (q) => q.eq('sourceId', fields.sourceId))
        .unique()
      if (!existing) {
        await ctx.db.insert('library', fields)
      } else {
        const { _id, _creationTime, ...saved } = existing
        const isSame = (Object.keys(fields) as (keyof typeof fields)[]).every(
          (key) => JSON.stringify(fields[key]) === JSON.stringify(saved[key]),
        )
        if (isSame) continue
        await ctx.db.replace('library', _id, fields)
      }
      changed += 1
    }
    return changed
  },
})
