import { useTranslation } from 'react-i18next'
import { AREA_PAGES, areaOf, useReportDue, type AreaPage } from '../lib/area'
import { goTo } from '../lib/path'
import { COUNT } from './classes'
import { Page } from './Page'
import { Title } from './Title'

/** The top of one of the client's own pages in Progress or Contact: the area, and tabs with its pages. */
export function AreaHeader({ page }: { page: AreaPage }) {
  const { t } = useTranslation()
  const isDue = useReportDue()
  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <Title>{t(`area.${areaOf(page)}`)}</Title>
      <Tabs page={page} counts={isDue ? { report: { shown: 1, says: t('report.isDue') } } : {}} />
    </div>
  )
}

/** The same while the page waits for the server, so that the tabs stay where they are. */
export function AreaConnecting({ page }: { page: AreaPage }) {
  const { t } = useTranslation()
  return (
    <Page>
      <AreaHeader page={page} />
      <p role="status">{t('backend.connecting')}</p>
    </Page>
  )
}

/** What waits on a page: the number as it is shown, and what it says to a screen reader. */
type Count = { shown: number | string; says: string }

/**
 * The pages of an area as tabs, which take each other's place, so that "Back" leaves all of them.
 * `pathOf` is for a coach; without it they are the client's own.
 */
export function Tabs({
  page: shown,
  counts,
  pathOf,
}: {
  page: AreaPage
  counts: Partial<Record<AreaPage, Count>>
  pathOf?: (page: AreaPage) => string
}) {
  const { t } = useTranslation()
  const area = areaOf(shown)
  return (
    <nav aria-label={t(`area.${area}`)} className="flex border-3 border-ink bg-white">
      {AREA_PAGES[area].map(({ page, own, label, icon: Icon }) => {
        const count = counts[page]
        return (
          <button
            key={page}
            type="button"
            aria-label={count && `${t(label)}, ${count.says}`}
            aria-current={page === shown ? 'page' : undefined}
            onClick={() => goTo(pathOf?.(page) ?? own, { replace: true })}
            className="flex min-h-16 min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-1 border-ink px-1 font-bold not-first:border-l-3 focus-visible:outline-3 focus-visible:outline-action aria-[current]:bg-ink aria-[current]:text-white md:min-h-14 md:flex-row md:gap-2 md:text-lg lg:gap-2.5 lg:text-xl"
          >
            <span className="relative">
              <Icon aria-hidden className="size-6 flex-none" />
              {count && <span className={`${COUNT} absolute -top-2 left-4 md:hidden`}>{count.shown}</span>}
            </span>
            <span className="max-w-full truncate max-md:text-sm max-[22.5rem]:text-xs">{t(label)}</span>
            {count && <span className={`${COUNT} max-md:hidden`}>{count.shown}</span>}
          </button>
        )
      })}
    </nav>
  )
}
