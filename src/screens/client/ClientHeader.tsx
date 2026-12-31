import { useQuery } from 'convex/react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { MAX_COMMENTS_SHOWN } from '../../../convex/model/comments'
import { Tabs } from '../../components/Area'
import { Back } from '../../components/Back'
import { Page } from '../../components/Page'
import { Title } from '../../components/Title'
import { areaOf, type AreaPage } from '../../lib/area'
import { weekStart } from '../../lib/dates'
import { clientPath, goTo, HOME } from '../../lib/path'
import { remarkCount } from '../../lib/remarks'
import { useToday } from '../../lib/useToday'

/**
 * The top of a client's page in Progress or Contact, for their coach: the name, the area, tabs with its
 * pages, and "Back" to all clients, which is in the header on a phone. An `action`, a `Button` of the page, is below.
 */
export function ClientHeader({
  clientId,
  page,
  name,
  action,
}: {
  clientId: string
  page: AreaPage
  /** Null without one, undefined until it is known. */
  name: string | null | undefined
  action?: ReactNode
}) {
  const { t } = useTranslation()
  const area = areaOf(page)
  const isContact = area === 'contact'
  const week = weekStart(useToday())
  const fresh = useQuery(api.comments.freshCount, isContact ? { clientId } : 'skip') ?? 0
  const worse = useQuery(api.reports.newest, isContact ? { clientId, weekStart: week } : 'skip')?.worse.length ?? 0
  const freshShown = remarkCount(fresh, undefined, MAX_COMMENTS_SHOWN)
  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          {/* The room stays taken while the name isn't known. */}
          <Title>{name === undefined ? '\u00a0' : (name ?? t('home.noName'))}</Title>
          <p className="pt-1 text-lg md:text-2xl">{t(`area.${area}`)}</p>
        </div>
        <Back className="flex-none" onBack={() => goTo(HOME)} />
      </div>
      <Tabs
        page={page}
        pathOf={(page) => clientPath(clientId, page)}
        counts={{
          ...(fresh > 0 && { remarks: { shown: freshShown, says: t('remarks.newCount', { number: freshShown }) } }),
          ...(worse > 0 && { report: { shown: worse, says: t('report.worseCount', { number: worse }) } }),
        }}
      />
      {action && <div className="flex max-md:*:w-full">{action}</div>}
    </div>
  )
}

/** The same while the page waits for the server, so that the tabs stay where they are. */
export function ClientConnecting({ clientId, page }: { clientId: string; page: AreaPage }) {
  const { t } = useTranslation()
  const name = useQuery(api.coachings.clients)?.find(({ id }) => id === clientId)?.name
  return (
    <Page>
      <ClientHeader clientId={clientId} page={page} name={name} />
      <p role="status">{t('backend.connecting')}</p>
    </Page>
  )
}
