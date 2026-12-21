import type { FunctionReturnType } from 'convex/server'
import type { api } from '../../convex/_generated/api'
import { BODY_PARTS } from '../../convex/model/bodyParts'
import { CATEGORIES, EQUIPMENT, FORCES, LEVELS, MECHANICS } from '../../convex/model/library'
import type { ExerciseFields } from '../../convex/model/trainings'

export type LibraryExercise = FunctionReturnType<typeof api.library.list>[number]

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

export type Search = { text: string } & { [F in Filter]?: (typeof FILTERS)[F][number] }

const wordsOf = (text: string) => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/**
 * The exercises that fit every filter and have every word, or its beginning, in their name. With a
 * muscle chosen, those that work it the most come first.
 */
export function searchLibrary(exercises: LibraryExercise[], { text, muscle, ...traits }: Search): LibraryExercise[] {
  const wanted = wordsOf(text)
  const found = exercises.filter((exercise) => {
    const words = wordsOf(exercise.name)
    return (
      wanted.every((start) => words.some((word) => word.startsWith(start))) &&
      (!muscle || exercise.primary.includes(muscle) || exercise.secondary.includes(muscle)) &&
      (Object.keys(traits) as (keyof typeof traits)[]).every((key) => !traits[key] || exercise[key] === traits[key])
    )
  })
  if (!muscle) return found
  const isMain = (exercise: LibraryExercise) => exercise.primary.includes(muscle)
  return [...found.filter(isMain), ...found.filter((exercise) => !isMain(exercise))]
}

/** What a coach's own exercise starts with when it is picked from the library. */
export const fieldsFrom = ({ id, name, primary, secondary, force }: LibraryExercise): Partial<ExerciseFields> => ({
  libraryId: id,
  name,
  bodyParts: [...primary, ...secondary],
  measure: force === 'static' ? 'seconds' : 'reps',
})
