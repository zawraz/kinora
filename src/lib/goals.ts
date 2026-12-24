import { ConvexError } from 'convex/values'
import type { TFunction } from 'i18next'
import { MAX_GOALS } from '../../convex/model/goals'

/** Why a change to a goal failed, when trying again wouldn't help; null for anything else. */
export function goalProblem(error: unknown, t: TFunction): string | null {
  const code = error instanceof ConvexError ? error.data?.code : undefined
  if (code === 'TOO_MANY_GOALS') return t('goals.tooMany', { number: MAX_GOALS })
  if (code === 'GOAL_NOT_FOUND') return t('goals.gone')
  return null
}
