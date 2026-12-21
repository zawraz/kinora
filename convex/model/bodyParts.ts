import { v, type Infer } from 'convex/values'

/** What the body map can show. Each needs a shape in src/components/BodyMap.tsx and a name in src/i18n. */
export const vBodyPart = v.union(
  v.literal('traps'),
  v.literal('shoulders'),
  v.literal('chest'),
  v.literal('biceps'),
  v.literal('triceps'),
  v.literal('forearms'),
  v.literal('abs'),
  v.literal('obliques'),
  v.literal('back'),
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
