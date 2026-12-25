import { useQuery } from 'convex/react'
import { PersonStanding } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { WayIn } from '../../components/WayIn'
import { goTo } from '../../lib/path'

/** The way in to a client's body map at `path`, with the number of points marked on it; for `WaysIn`. */
export function BodyWayIn({ clientId, path }: { clientId: string; path: string }) {
  const { t } = useTranslation()
  const points = useQuery(api.bodyPoints.currentCount, { clientId }) ?? 0
  return (
    <WayIn
      icon={PersonStanding}
      title={t('body.title')}
      fact={points > 0 ? t('points.count', { count: points }) : undefined}
      onOpen={() => goTo(path)}
    />
  )
}
