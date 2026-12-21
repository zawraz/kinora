import { v, type Infer } from 'convex/values'
import { vBodyPart, type BodyPart } from './bodyParts'

// The values below are the dataset's own; their names on screen are in src/i18n.

export const vEquipment = v.union(
  v.literal('body only'),
  v.literal('barbell'),
  v.literal('dumbbell'),
  v.literal('e-z curl bar'),
  v.literal('kettlebells'),
  v.literal('cable'),
  v.literal('machine'),
  v.literal('bands'),
  v.literal('medicine ball'),
  v.literal('exercise ball'),
  v.literal('foam roll'),
  v.literal('other'),
)
export const vMechanic = v.union(v.literal('compound'), v.literal('isolation'))
export const vForce = v.union(v.literal('push'), v.literal('pull'), v.literal('static'))
export const vLevel = v.union(v.literal('beginner'), v.literal('intermediate'), v.literal('expert'))
export const vCategory = v.union(
  v.literal('strength'),
  v.literal('stretching'),
  v.literal('plyometrics'),
  v.literal('cardio'),
  v.literal('powerlifting'),
  v.literal('olympic weightlifting'),
  v.literal('strongman'),
)

export const EQUIPMENT = vEquipment.members.map((member) => member.value)
export const MECHANICS = vMechanic.members.map((member) => member.value)
export const FORCES = vForce.members.map((member) => member.value)
export const LEVELS = vLevel.members.map((member) => member.value)
export const CATEGORIES = vCategory.members.map((member) => member.value)

/** What an exercise can be found by. */
export const vLibraryTraits = v.object({
  /** In English, like the instructions. */
  name: v.string(),
  primary: v.array(vBodyPart),
  secondary: v.array(vBodyPart),
  equipment: vEquipment,
  mechanic: vMechanic,
  force: vForce,
  level: vLevel,
  category: vCategory,
})
export type LibraryTraits = Infer<typeof vLibraryTraits>

/** How to do it. Both may be empty. */
export const vGuide = v.object({
  instructions: v.array(v.string()),
  /** Links to the dataset's own files; the pictures are never stored here. */
  images: v.array(v.string()),
})

export const vLibraryFields = vLibraryTraits.extend({ ...vGuide.fields, sourceId: v.string() })
export type LibraryFields = Infer<typeof vLibraryFields>

/** One fixed version of the dataset, so that a renamed file never breaks a picture. */
const SOURCE =
  'https://raw.githubusercontent.com/yuhonas/free-exercise-db/a304abf2afcf2d2e89db658431f2a1ae52b5ebf1'
export const SOURCE_DATA = `${SOURCE}/dist/exercises.json`

/** The dataset's names for muscles, where the app has another. */
const PARTS: Record<string, BodyPart> = {
  abdominals: 'abs',
  quadriceps: 'quads',
  'middle back': 'middleBack',
  'lower back': 'lowerBack',
}

type SourceExercise = Omit<LibraryFields, 'sourceId' | 'primary' | 'secondary'> & {
  id: string
  primaryMuscles: string[]
  secondaryMuscles: string[]
}

/** An exercise as the library keeps it. The database checks the values when it is saved. */
export function fromSource(exercise: SourceExercise): LibraryFields {
  const { id, name, equipment, mechanic, force, level, category, instructions, images } = exercise
  const primary = exercise.primaryMuscles.map((muscle) => PARTS[muscle] ?? (muscle as BodyPart))
  const secondary = exercise.secondaryMuscles
    .map((muscle) => PARTS[muscle] ?? (muscle as BodyPart))
    .filter((part) => !primary.includes(part))
  return {
    sourceId: id,
    name,
    primary,
    secondary,
    equipment,
    mechanic,
    force,
    level,
    category,
    instructions,
    images: images.map((path) => `${SOURCE}/exercises/${encodeURI(path)}`),
  }
}
