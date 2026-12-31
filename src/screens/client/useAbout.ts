import { createElement } from 'react'
import { useTranslation } from 'react-i18next'
import type { PlanExercise } from '../../lib/library'
import { useGuide } from '../../lib/useGuide'
import { About } from './About'

/** The question mark by an exercise's name, for a sheet's `info`; null when there is nothing behind it. */
export function useAbout({ bodyParts = [], libraryId, ownId }: Partial<Pick<PlanExercise, 'bodyParts' | 'libraryId' | 'ownId'>>) {
  const { t } = useTranslation()
  const guide = useGuide({ libraryId, ownId })
  if (bodyParts.length === 0 && !guide) return null
  return { label: t(guide ? 'library.howTo' : 'client.bodyParts'), content: createElement(About, { bodyParts, guide }) }
}
