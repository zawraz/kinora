import { v, type Infer } from 'convex/values'

/**
 * The muscle groups of the exercise library's dataset; see "Exercise library" in the README. Each
 * needs a shape in src/components/BodyMap.tsx and a name in src/i18n.
 */
export const vBodyPart = v.union(
  v.literal('neck'),
  v.literal('traps'),
  v.literal('shoulders'),
  v.literal('chest'),
  v.literal('biceps'),
  v.literal('triceps'),
  v.literal('forearms'),
  v.literal('abs'),
  v.literal('lats'),
  v.literal('middleBack'),
  v.literal('lowerBack'),
  v.literal('glutes'),
  v.literal('abductors'),
  v.literal('adductors'),
  v.literal('quads'),
  v.literal('hamstrings'),
  v.literal('calves'),
)
export type BodyPart = Infer<typeof vBodyPart>
export const BODY_PARTS: readonly BodyPart[] = vBodyPart.members.map((member) => member.value)

/** Exercises saved before the library may still have the two parts it doesn't know. */
export const vStoredBodyPart = v.union(vBodyPart, v.literal('back'), v.literal('obliques'))

/** The parts as they are called now. */
export const currentParts = (stored: Infer<typeof vStoredBodyPart>[]): BodyPart[] => [
  ...new Set(
    stored.flatMap((part): BodyPart[] =>
      part === 'back' ? ['lats', 'middleBack'] : part === 'obliques' ? ['abs'] : [part],
    ),
  ),
]
