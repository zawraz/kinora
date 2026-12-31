import type { PaginationStatus } from 'convex/react'
import { Pencil } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Moving } from '../../components/Moving'
import { Said } from '../../components/Said'
import { ShowMore } from '../../components/ShowMore'
import { useFocusAfterLeaving } from '../../lib/useFocusAfterLeaving'
import { useOpenItem, withOpen } from '../../lib/useOpenItem'

const MORE = 10

/** What the form of an entry does with it. */
export type EntryActions = {
  /** Runs the change, then says to a screen reader what it gives. */
  onSave: (change: () => Promise<string>) => Promise<void>
  /** Gets whether there was still something to delete. */
  onRemove: () => Promise<boolean>
  onClose: () => void
}

/**
 * Every entry of a client's measurements, the newest day first and a few at a time, each a button
 * that opens its form. One whose form is open stays until it is closed.
 */
export function EntryList<Entry extends { id: string; date: string; at: number }>({
  title,
  none,
  isWide = false,
  paged: { results, status, loadMore },
  textOf,
  remove,
  sheetOf,
}: {
  /** What the list is called in a sheet, under the title of that; "Entries" of a page without it. */
  title?: string
  /** What it says without any; that there are none yet, when left out. */
  none?: string
  /** In two columns where there is room, for one that isn't beside something else. */
  isWide?: boolean
  paged: { results: Entry[]; status: PaginationStatus; loadMore: (count: number) => void }
  /** The two lines of an entry. */
  textOf: (entry: Entry) => { title: string; about: ReactNode }
  /** Gets whether there was still something to delete. */
  remove: (id: Entry['id']) => Promise<boolean>
  sheetOf: (entry: Entry, actions: EntryActions) => ReactNode
}) {
  const { t } = useTranslation()
  const Heading = title === undefined ? 'h2' : 'h3'
  const { list, rest, leave, keep } = useFocusAfterLeaving<HTMLElement>()
  const [openId, setOpenId] = useState<Entry['id'] | null>(null)
  const [said, setSaid] = useState('')
  const open = useOpenItem(results, openId)
  const shown = withOpen(results, open, 'newest')
  // All that came may be deleted while there are more.
  const isUsedUp = results.length === 0 && status === 'CanLoadMore'
  useEffect(() => {
    if (isUsedUp) loadMore(MORE)
  }, [isUsedUp, loadMore])

  return (
    <Moving as="section" isStill={status === 'LoadingFirstPage'} ref={rest} tabIndex={-1} className="flex flex-col gap-3 outline-none">
      <Said text={said} />
      <Heading className="text-xl font-extrabold md:text-2xl">{title ?? t('measurements.entries')}</Heading>
      {shown.length === 0 && status === 'Exhausted' && <p className="text-lg">{none ?? t('measurements.none')}</p>}
      {shown.length > 0 && (
        <Moving as="ul" ref={list} className={isWide ? 'grid gap-2 md:grid-cols-2' : 'flex flex-col gap-2'}>
          {shown.map((entry) => {
            const { title, about } = textOf(entry)
            return (
              <li key={entry.id} data-id={entry.id} tabIndex={-1} className="outline-none">
                <button
                  type="button"
                  data-opener
                  onClick={() => setOpenId(entry.id)}
                  className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 bg-quiet px-4 py-2 text-left focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action"
                >
                  <span className="min-w-0 wrap-anywhere">
                    <strong className="block text-lg leading-snug">{title}</strong> {about}
                  </span>{' '}
                  <Pencil role="img" aria-hidden={false} aria-label={t('measurements.changeEntry')} className="size-5 flex-none" />
                </button>
              </li>
            )
          })}
        </Moving>
      )}
      <ShowMore list={list} status={status} onMore={() => loadMore(MORE)} />
      {open &&
        sheetOf(open, {
          onSave: async (change) => {
            setSaid('')
            setSaid(await change())
          },
          onRemove: async () => {
            setSaid('')
            let isRemoved = false
            await leave(open.id, async () => (isRemoved = await remove(open.id)))
            if (isRemoved) setSaid(t('measurements.wasRemoved'))
            return isRemoved
          },
          onClose: () => {
            keep(open.id)
            setOpenId(null)
          },
        })}
    </Moving>
  )
}
