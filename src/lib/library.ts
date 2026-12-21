import type { FunctionReturnType } from 'convex/server'
import type { api } from '../../convex/_generated/api'
import { BODY_PARTS } from '../../convex/model/bodyParts'
import { CATEGORIES, EQUIPMENT, FORCES, LEVELS, MECHANICS } from '../../convex/model/library'
import type { Id } from '../../convex/_generated/dataModel'
import type { ExerciseFields } from '../../convex/model/trainings'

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

/** What is known about an exercise before the coach completes it for a training. */
export type ExerciseStart = Partial<ExerciseFields> & { ownId?: Id<'ownExercises'> }

/** What an exercise starts with when it is picked. */
export function fieldsFrom(exercise: LibraryExercise): ExerciseStart {
  const { name, primary, secondary, force } = exercise
  return {
    ...('isOwn' in exercise ? { ownId: exercise.id } : { libraryId: exercise.id }),
    name,
    bodyParts: [...primary, ...secondary],
    measure: force === 'static' ? 'seconds' : 'reps',
  }
}
