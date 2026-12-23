import { useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { videoOf } from '../../convex/model/videos'
import type { ExerciseStart } from './library'

/** How to do an exercise: videos, pictures and steps. Null when there are none, or not yet. */
export function useGuide({ libraryId, ownId }: Pick<ExerciseStart, 'libraryId' | 'ownId'>) {
  const own = useQuery(api.ownExercises.get, ownId ? { id: ownId } : 'skip')
  const library = useQuery(api.library.guide, libraryId && !ownId ? { id: libraryId } : 'skip')
  const guide = own ?? library
  if (!guide) return null
  const { images, instructions } = guide
  const videos = own ? own.videos.flatMap((link) => videoOf(link) ?? []) : []
  if (images.length === 0 && instructions.length === 0 && videos.length === 0) return null
  // The library is in English; what language a coach writes in is not known.
  return { images, instructions, videos, language: own ? undefined : 'en' }
}
