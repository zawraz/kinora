import { useQuery } from 'convex/react'
import { Ruler } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { WayIn } from '../../components/WayIn'
import { currentLanguage } from '../../i18n'
import { goTo } from '../../lib/path'
import { weightText } from '../../lib/weights'

/** The way in to a client's weight and sizes at `path`, with the last weight on it; for `WaysIn`. */
export function WeightWayIn({ clientId, path }: { clientId: string; path: string }) {
  const { t } = useTranslation()
  const last = useQuery(api.weights.last, { clientId }) ?? null
  return (
    <WayIn
      icon={Ruler}
      title={t('measurements.title')}
      fact={last === null ? undefined : weightText(last, currentLanguage())}
      onOpen={() => goTo(path)}
    />
  )
}
