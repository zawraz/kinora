import { ConvexError } from 'convex/values'
import type { TFunction } from 'i18next'
import { EARLIEST_DATE } from '../../convex/model/dates'

/** Why a change to a visit failed, when trying again wouldn't help; null for anything else. */
export function visitProblem(error: unknown, t: TFunction): string | null {
  const code = error instanceof ConvexError ? error.data?.code : undefined
  if (code === 'VISIT_NOT_FOUND') return t('visits.gone')
  if (code === 'VISIT_EMPTY') return t('visits.empty')
  if (code === 'INVALID_DATE') return t('visits.wrongDate', { year: EARLIEST_DATE.slice(0, 4) })
  return null
}
