import { useQuery } from 'convex/react'
import { CircleAlert, ClipboardList, MessageCircle, PersonStanding } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { openWeek } from '../../convex/model/reports'
import { Badge } from '../components/Badge'
import { Blocks } from '../components/Block'
import { WayIn, WaysIn } from '../components/WayIn'
import { BODY, goTo, MEASUREMENTS, REMARKS, REPORT } from '../lib/path'
import { remarkCount } from '../lib/remarks'
import { useToday } from '../lib/useToday'
import { GoalsNow } from './client/Goals'
import { LastVisit } from './client/Visits'
import { WeightWayIn } from './client/WeightWayIn'

/** Under a client's trainings: the ways in to the rest of their pages, then what matters now. */
export function WeekAndBody({ clientId, hasCoach }: { clientId: Id<'users'>; hasCoach: boolean }) {
  const { t } = useTranslation()
  const week = openWeek(useToday())
  const mine = useQuery(api.reports.mine, week === null ? 'skip' : { weekStart: week })
  // A report is due only when there is a coach to read it, and stays so until it is sent or its time is over.
  const isDue = hasCoach && mine?.report === null
  const current = useQuery(api.comments.currentCount, { clientId })?.current ?? 0
  const remarks = remarkCount(current)
  const points = useQuery(api.bodyPoints.currentCount, { clientId }) ?? 0

  return (
    <div className="flex flex-col gap-6 max-lg:pb-6 md:gap-8">
      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-bold md:text-3xl">{t('report.weekAndBody')}</h2>
        <WaysIn>
          <WayIn
            icon={ClipboardList}
            title={t('report.title')}
            badge={isDue && <Badge icon={CircleAlert} word={t('report.due')} isDark />}
            isUrgent={isDue}
            onOpen={() => goTo(REPORT)}
          />
          <WayIn
            icon={MessageCircle}
            title={t('remarks.title')}
            badge={current > 0 && <Badge icon={MessageCircle} count={remarks} label={t('remarks.currentCount', { number: remarks })} />}
            onOpen={() => goTo(REMARKS)}
          />
          <WeightWayIn clientId={clientId} path={MEASUREMENTS} />
          <WayIn
            icon={PersonStanding}
            title={t('body.title')}
            fact={points > 0 ? t('points.count', { count: points }) : undefined}
            onOpen={() => goTo(BODY)}
          />
        </WaysIn>
      </section>
      <Blocks>
        <GoalsNow clientId={clientId} />
        <LastVisit />
      </Blocks>
    </div>
  )
}
