import { ConvexError } from 'convex/values'
import type { TFunction } from 'i18next'

/** The visit was deleted meanwhile, such as on another device. */
export const isVisitGone = (error: unknown) => error instanceof ConvexError && error.data?.code === 'VISIT_NOT_FOUND'

/** Why a change to a visit failed, when trying again wouldn't help; null for anything else. */
export function visitProblem(error: unknown, t: TFunction): string | null {
  if (isVisitGone(error)) return t('visits.gone')
  if (error instanceof ConvexError && error.data?.code === 'VISIT_EMPTY') return t('visits.empty')
  return null
}
