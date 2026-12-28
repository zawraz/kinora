import { ConvexError } from 'convex/values'
import type { TFunction } from 'i18next'
import { MAX_OPEN_ITEMS } from '../../convex/model/notebook'

/** Why a change to the notebook failed, when trying again wouldn't help; null for anything else. */
export function notebookProblem(error: unknown, t: TFunction): string | null {
  const code = error instanceof ConvexError ? error.data?.code : undefined
  if (code === 'TOO_MANY_ITEMS') return t('notebook.tooMany', { number: MAX_OPEN_ITEMS })
  if (code === 'ITEM_NOT_FOUND') return t('notebook.gone')
  return null
}
