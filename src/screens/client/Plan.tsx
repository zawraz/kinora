import type { ComponentProps } from 'react'
import { planOfClient } from '../../lib/plan'
import { useIsPhone } from '../../lib/useIsPhone'
import type { ClientPage } from '../../lib/progress'
import { TrainingList, type Heading } from './TrainingList'
import { WeekCard, WeekMap } from './WeekMap'

/**
 * The client's trainings and their week on the body map. The coach can change the plan here, the
 * client starts a training; both enter results.
 */
export function Plan({
  client,
  onShow,
  heading,
  ...recordings
}: {
  client: ClientPage
  onShow: (step: string) => void
  heading?: Heading
} & Pick<ComponentProps<typeof TrainingList>, 'recordingsOf' | 'onRecordingsClosed'>) {
  const isPhone = useIsPhone()
  if (isPhone) {
    // The week is the deck's last card.
    return (
      <div className="flex flex-1 flex-col">
        <TrainingList
          plan={planOfClient(client)}
          onShow={onShow}
          heading={heading}
          {...recordings}
          deck={{ week: <WeekCard client={client} />, summary: client.summary }}
        />
      </div>
    )
  }
  const trainings = <TrainingList key="trainings" plan={planOfClient(client)} onShow={onShow} heading={heading} {...recordings} />
  const map = <WeekMap key="map" client={client} />
  const isCoach = client.viewer === 'coach'
  return (
    // On a phone the coach sees the week first, and the client what to do next.
    <div className={`flex flex-col gap-8 lg:gap-12 ${isCoach ? 'lg:flex-row-reverse' : 'lg:flex-row'}`}>
      {isCoach ? [map, trainings] : [trainings, map]}
    </div>
  )
}
