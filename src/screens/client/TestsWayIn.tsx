import { useQuery } from 'convex/react'
import { Trophy } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { WayIn } from '../../components/WayIn'
import { currentLanguage } from '../../i18n'
import { formatPastDay } from '../../lib/dates'
import { goTo } from '../../lib/path'
import { useToday } from '../../lib/useToday'

/** The way in to a client's tests at `path`, with the day of the latest result; for `WaysIn`. */
export function TestsWayIn({ clientId, path }: { clientId: string; path: string }) {
  const { t } = useTranslation()
  const now = useToday()
  const last = useQuery(api.tests.lastDay, { clientId }) ?? null
  return (
    <WayIn
      icon={Trophy}
      title={t('tests.title')}
      fact={last === null ? undefined : formatPastDay(last, now, currentLanguage())}
      onOpen={() => goTo(path)}
    />
  )
}
