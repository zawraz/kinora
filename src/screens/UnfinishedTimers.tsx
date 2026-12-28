import { Trophy } from 'lucide-react'
import type { ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { Runner } from '../components/Runner'
import { WayIn, WaysIn } from '../components/WayIn'
import { goTo, TESTS, testTimerPath, timerPath } from '../lib/path'
import { opensTimer, type ClientPage } from '../lib/progress'
import { testOfRun } from '../lib/testRuns'
import { useRuns } from '../lib/useRun'

type Left = { id: string; name: string; path: string; icon: ComponentProps<typeof WayIn>['icon'] }

/** The live timers on this device that no training's card leads to any more, and those of tests, to be finished or discarded. */
export function UnfinishedTimers({ client }: { client: ClientPage }) {
  const { t } = useTranslation()
  const runs = useRuns(client.id)
  // The cards of another step say nothing about the ones the client is at.
  const isElsewhere = client.current !== null && client.shown !== client.current
  const left = runs.flatMap<Left>(({ trainingId: id, run }) => {
    const timed = testOfRun(id)
    if (!timed) return isElsewhere || opensTimer(client, id) ? [] : [{ id, name: run.name, path: timerPath(id), icon: Runner }]
    const { clientId, test } = timed
    if (clientId !== client.id || !test) return []
    return [{ id, name: t(`tests.builtIn.${test}.name`), path: testTimerPath(TESTS, test), icon: Trophy }]
  })
  if (left.length === 0) return null
  return (
    <WaysIn>
      {left.map(({ id, name, path, icon }) => (
        <WayIn key={id} icon={icon} title={t('endurance.unfinishedTimer', { name })} isUrgent onOpen={() => goTo(path)} />
      ))}
    </WaysIn>
  )
}
