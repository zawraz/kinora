import type { FunctionReturnType } from 'convex/server'
import type { api } from '../../convex/_generated/api'
import { BODY_PARTS } from '../../convex/model/bodyParts'
import { CATEGORIES, EQUIPMENT, FORCES, LEVELS, MECHANICS } from '../../convex/model/library'
import type { Id } from '../../convex/_generated/dataModel'
import type { ExerciseFields, SentExercise } from '../../convex/model/trainings'

/** An exercise to pick: from the library, or one of the coach's own. */
export type LibraryExercise =
  | FunctionReturnType<typeof api.library.list>[number]
  | (FunctionReturnType<typeof api.ownExercises.list>[number] & { isOwn: true })

/** The library with the coach's own exercises among the others, by name. */
export const withOwn = (
  library: FunctionReturnType<typeof api.library.list>,
  own: FunctionReturnType<typeof api.ownExercises.list>,
): LibraryExercise[] =>
  [...library, ...own.map((exercise) => ({ ...exercise, isOwn: true as const }))].sort((a, b) =>
    a.name.localeCompare(b.name),
  )

/** What the library can be narrowed down by, and the values to choose from. */
export const FILTERS = {
  muscle: BODY_PARTS,
  equipment: EQUIPMENT,
  category: CATEGORIES,
  level: LEVELS,
  mechanic: MECHANICS,
  force: FORCES,
} as const
export type Filter = keyof typeof FILTERS
export const FILTER_NAMES = Object.keys(FILTERS) as Filter[]

export type Search = { text: string; onlyFavorites?: boolean } & { [F in Filter]?: (typeof FILTERS)[F][number] }

const wordsOf = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/**
 * The exercises that fit every filter and have every word, or its beginning, in their name. With a
 * muscle chosen, those that work it the most come first.
 */
export function searchLibrary(
  exercises: LibraryExercise[],
  { text, muscle, onlyFavorites, ...traits }: Search,
  favorites: ReadonlySet<string> = new Set(),
): LibraryExercise[] {
  const wanted = wordsOf(text)
  const found = exercises.filter((exercise) => {
    const words = wordsOf(exercise.name)
    return (
      (!onlyFavorites || favorites.has(exercise.id)) &&
      wanted.every((start) => words.some((word) => word.startsWith(start))) &&
      (!muscle || exercise.primary.includes(muscle) || exercise.secondary.includes(muscle)) &&
      (Object.keys(traits) as (keyof typeof traits)[]).every((key) => !traits[key] || exercise[key] === traits[key])
    )
  })
  if (!muscle) return found
  const isMain = (exercise: LibraryExercise) => exercise.primary.includes(muscle)
  return [...found.filter(isMain), ...found.filter((exercise) => !isMain(exercise))]
}

/** An exercise in a plan: what it is, and what the coach asks for in it. */
export type PlanExercise = ExerciseFields & { ownId?: Id<'ownExercises'> }

/** The same as the server takes it: one of the coach's own has its name and body parts in one place for every plan. */
export function fieldsOf({ ownId, name, bodyParts, libraryId, rir, load, level, rest, ...others }: PlanExercise): SentExercise {
  const plan = { ...others, rir: rir ?? null, load: load ?? ('kg' as const), level: level ?? '', rest: rest ?? null }
  return ownId ? { ...plan, ownId } : { ...plan, name, bodyParts, libraryId }
}

/** What an exercise starts with in a plan when it is picked. */
export function fieldsFrom(exercise: LibraryExercise): PlanExercise {
  const { name, primary, secondary, force } = exercise
  return {
    ...('isOwn' in exercise ? { ownId: exercise.id } : { libraryId: exercise.id }),
    name,
    bodyParts: [...primary, ...secondary],
    sets: 3,
    measure: force === 'static' ? 'seconds' : 'reps',
    target: '',
    weight: '',
    note: '',
  }
}
