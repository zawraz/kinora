import { planOfClient } from '../../lib/plan'
import { useIsPhone } from '../../lib/useIsPhone'
import type { ClientPage } from '../../lib/progress'
import { TrainingList } from './TrainingList'
import { WeekCard, WeekMap } from './WeekMap'

/**
 * The client's trainings and their week on the body map. The coach can change the plan here, the
 * client starts a training; both enter results.
 */
export function Plan({
  client,
  week,
  onShow,
}: {
  client: ClientPage
  week: string
  onShow: (step: string) => void
}) {
  const isPhone = useIsPhone()
  if (isPhone) {
    // The week is the deck's last card.
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <TrainingList
          plan={planOfClient(client)}
          week={week}
          onShow={onShow}
          deck={{ week: <WeekCard client={client} />, summary: client.summary }}
        />
      </div>
    )
  }
  const trainings = <TrainingList key="trainings" plan={planOfClient(client)} week={week} onShow={onShow} />
  const map = <WeekMap key="map" client={client} />
  const isCoach = client.viewer === 'coach'
  return (
    // On a phone the coach sees the week first, and the client what to do next.
    <div className={`flex flex-col gap-8 lg:gap-12 ${isCoach ? 'lg:flex-row-reverse' : 'lg:flex-row'}`}>
      {isCoach ? [map, trainings] : [trainings, map]}
    </div>
  )
}
