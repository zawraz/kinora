import type { PaginationStatus } from 'convex/react'
import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { useFocusOnMore } from '../lib/useFocusOnMore'
import { Button } from './Button'

/**
 * Loads more of a paged `list`, after which the keyboard focus is on the first of what came. Nothing
 * when there is no more. Each `<li>` needs `data-id` and `tabIndex={-1}`.
 */
export function ShowMore({
  list,
  status,
  onMore,
}: {
  list: RefObject<HTMLUListElement | null>
  status: PaginationStatus
  onMore: () => void
}) {
  const { t } = useTranslation()
  const focusOnMore = useFocusOnMore(list, status === 'Exhausted')
  if (status !== 'CanLoadMore' && status !== 'LoadingMore') return null
  return (
    <Button
      look="quiet"
      className="min-h-12! self-start py-2"
      disabled={status === 'LoadingMore'}
      onClick={(event) => {
        focusOnMore(event.currentTarget)
        onMore()
      }}
    >
      {t('comments.more')}
    </Button>
  )
}
