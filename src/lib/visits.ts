import { ConvexError } from 'convex/values'
import type { TFunction } from 'i18next'
import { EARLIEST_DATE } from '../../convex/model/dates'

const codeOf = (error: unknown): unknown => (error instanceof ConvexError ? error.data?.code : undefined)

/** The visit was deleted meanwhile, such as on another device. */
export const isVisitGone = (error: unknown) => codeOf(error) === 'VISIT_NOT_FOUND'

/** Why a change to a visit failed, when trying again wouldn't help; null for anything else. */
export function visitProblem(error: unknown, t: TFunction): string | null {
  if (isVisitGone(error)) return t('visits.gone')
  if (codeOf(error) === 'VISIT_EMPTY') return t('visits.empty')
  if (codeOf(error) === 'INVALID_DATE') return t('visits.wrongDate', { year: EARLIEST_DATE.slice(0, 4) })
  return null
}
