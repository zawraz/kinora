import { ConvexError, v, type Infer } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { currentParts, type BodyPart } from './bodyParts'
import { activeCoaching } from './coachings'
import { vGuide, vLibraryTraits } from './library'
import { checkName, checkText } from './trainings'
import { currentUser, requireCoach } from './users'
import { isPictureLink, videoOf } from './videos'

/** What a coach writes about an exercise of their own. Found by the same traits as the library's. */
export const vOwnFields = vLibraryTraits.extend({
  ...vGuide.fields,
  /** Links to YouTube, TikTok or Instagram; see `videoOf`. */
  videos: v.array(v.string()),
})
export type OwnFields = Infer<typeof vOwnFields>

// The picker loads all of a coach's exercises at once, so these bound its size.
export const MAX_OWN = 300
export const MAX_STEPS = 20
export const MAX_STEP = 500
export const MAX_IMAGES = 6
export const MAX_VIDEOS = 4
export const MAX_LINK = 1000

function checkList(items: string[], max: number, maxLength: number): string[] {
  const filled = items.map((item) => checkText(item, maxLength)).filter(Boolean)
  if (filled.length > max) throw new ConvexError({ code: 'TOO_MANY' })
  return filled
}

export function checkOwn(fields: OwnFields): OwnFields {
  const primary = [...new Set(fields.primary)]
  const images = [...new Set(checkList(fields.images, MAX_IMAGES, MAX_LINK))]
  if (!images.every(isPictureLink)) throw new ConvexError({ code: 'INVALID_PICTURE' })
  const videos = checkList(fields.videos, MAX_VIDEOS, MAX_LINK).map((link) => {
    const video = videoOf(link)
    if (!video) throw new ConvexError({ code: 'INVALID_VIDEO' })
    return video.url
  })
  return {
    ...fields,
    name: checkName(fields.name),
    primary,
    secondary: [...new Set(fields.secondary)].filter((part) => !primary.includes(part)),
    instructions: checkList(fields.instructions, MAX_STEPS, MAX_STEP),
    images,
    videos: [...new Set(videos)],
  }
}

/** The exercise, when it is the signed-in coach's and not deleted. */
export async function requireOwn(ctx: QueryCtx, id: Id<'ownExercises'>): Promise<Doc<'ownExercises'>> {
  const coach = await requireCoach(ctx)
  const own = await ctx.db.get('ownExercises', id)
  if (!own || own.endedAt !== undefined || own.coachId !== coach._id) {
    throw new ConvexError({ code: 'EXERCISE_NOT_FOUND' })
  }
  return own
}

/** The exercise, when the signed-in user is its coach or that coach's client; null otherwise, and once deleted. */
export async function visibleOwn(ctx: QueryCtx, id: Id<'ownExercises'>): Promise<Doc<'ownExercises'> | null> {
  const user = await currentUser(ctx)
  const own = await ctx.db.get('ownExercises', id)
  if (!user || !own || own.endedAt !== undefined) return null
  if (own.coachId === user._id) return own
  return (await activeCoaching(ctx, user._id))?.coachId === own.coachId ? own : null
}

/** Every part an exercise of the library or a coach's own works, the main ones first. */
export const partsOf = ({ primary, secondary }: Pick<OwnFields, 'primary' | 'secondary'>): BodyPart[] => [
  ...primary,
  ...secondary,
]

/** Reads a coach's own exercise, a repeated one only once: a long plan has the same one in every week. */
export function ownFinder(ctx: QueryCtx) {
  const found = new Map<Id<'ownExercises'>, Promise<Doc<'ownExercises'> | null>>()
  return (id: Id<'ownExercises'>) => {
    const own = found.get(id) ?? ctx.db.get('ownExercises', id)
    found.set(id, own)
    return own
  }
}

/** The parts an exercise works, for counting what was done, also after it is deleted. */
export async function bodyPartsOf(
  ctx: QueryCtx,
  exercise: Doc<'exercises'>,
  findOwn = ownFinder(ctx),
): Promise<BodyPart[]> {
  if (!('ownId' in exercise)) return currentParts(exercise.bodyParts)
  const own = await findOwn(exercise.ownId)
  return own ? partsOf(own) : []
}

type Missing = 'deleted' | 'private'

/** What a coach's own exercise is for a client of `coachId`: without a name once it is deleted, or when it is another coach's. */
export function whatIsOwn(
  own: Doc<'ownExercises'> | null,
  coachId: Id<'users'> | undefined,
): { name: string; bodyParts: BodyPart[]; ownId?: Id<'ownExercises'>; missing?: Missing } {
  if (!own || own.endedAt !== undefined) return { name: '', bodyParts: [], missing: 'deleted' }
  if (own.coachId !== coachId) return { name: '', bodyParts: [], missing: 'private' }
  return { name: own.name, ownId: own._id, bodyParts: partsOf(own) }
}

/**
 * What an exercise in a client's plan is. A coach's own exercise is shown only while they are the
 * client's coach (`coachId`).
 */
export async function whatIs(
  ctx: QueryCtx,
  exercise: Doc<'exercises'>,
  coachId: Id<'users'> | undefined,
  findOwn = ownFinder(ctx),
): Promise<{
  name: string
  bodyParts: BodyPart[]
  libraryId?: Id<'library'>
  ownId?: Id<'ownExercises'>
  missing?: Missing
}> {
  if (!('ownId' in exercise)) {
    const { name, libraryId } = exercise
    return { name, libraryId, bodyParts: currentParts(exercise.bodyParts) }
  }
  return whatIsOwn(await findOwn(exercise.ownId), coachId)
}
