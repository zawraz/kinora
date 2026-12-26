import { useTranslation } from 'react-i18next'
import { Runner } from '../components/Runner'
import { WayIn, WaysIn } from '../components/WayIn'
import { goTo, timerPath } from '../lib/path'
import { opensTraining, type ClientPage } from '../lib/progress'
import { useRuns } from '../lib/useRun'

/** The live timers on this device that no training's card leads to any more, to be finished or discarded. */
export function UnfinishedTimers({ client }: { client: ClientPage }) {
  const { t } = useTranslation()
  const runs = useRuns(client.id)
  // The cards of another step say nothing about the ones the client is at.
  if (client.current !== null && client.shown !== client.current) return null
  const left = runs.filter(({ trainingId }) => !opensTraining(client, trainingId))
  if (left.length === 0) return null
  return (
    <WaysIn>
      {left.map(({ trainingId, run }) => (
        <WayIn
          key={trainingId}
          icon={Runner}
          title={t('endurance.unfinishedTimer', { name: run.name })}
          isUrgent
          onOpen={() => goTo(timerPath(trainingId))}
        />
      ))}
    </WaysIn>
  )
}
