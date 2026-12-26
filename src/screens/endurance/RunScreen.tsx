import { useMutation } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { plannedSeconds } from '../../../convex/model/endurance'
import { ActionBar } from '../../components/ActionBar'
import { Alert } from '../../components/Alert'
import { Block } from '../../components/Block'
import { Button } from '../../components/Button'
import { BAR_BUTTON } from '../../components/classes'
import { Page, PageHeader } from '../../components/Page'
import { today } from '../../lib/dates'
import type { Endurance } from '../../lib/endurance'
import { goTo, HOME } from '../../lib/path'
import type { ClientPage, Training } from '../../lib/progress'
import { useSaving } from '../../lib/useSaving'
import { DiscardTimer } from './DiscardTimer'
import { DoneRulers, type Numbers } from './DoneRulers'
import { PlannedCard } from './PlannedCard'

/** The live timer, as the screens that lead to it see it. */
export type Timer = {
  /** It was started, and what it has isn't sent yet. */
  isOn: boolean
  /** Starts it, or goes back to the one that is on. */
  onOpen: () => void
  onDiscard: () => void
}

/** An endurance training as the client opens it: what is planned, and one tap to say it is done. */
export function RunScreen({
  training: { id, name },
  endurance: { parts, last },
  step,
  paces,
  timer,
}: {
  training: Training
  endurance: Endurance
  /** The step the client is at; null when their cycle is over. */
  step: string | null
  paces: ClientPage['paces']
  timer: Timer
}) {
  const { t } = useTranslation()
  const [numbers, setNumbers] = useState<Numbers>({})
  const saveDone = useMutation(api.endurance.save)
  const { save, state } = useSaving(async (step: string) => {
    await saveDone({ id, step, date: today(), done: { planned: parts, ...numbers }, isComplete: true })
    goTo(HOME)
  })
  return (
    <Page>
      <PageHeader title={name} text={t('endurance.minutesInAll', { count: Math.round(plannedSeconds(parts) / 60) })} />
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-10">
        <div className="min-w-0 flex-1">
          <PlannedCard parts={parts} paces={paces} />
        </div>
        {step !== null && !timer.isOn && (
          <div className="lg:w-88 lg:flex-none">
            <Block title={t('endurance.withoutTimer')}>
              <DoneRulers
                planned={parts}
                start={{}}
                last={last}
                paces={paces}
                onChange={(fields) => setNumbers((before) => ({ ...before, ...fields }))}
              />
            </Block>
          </div>
        )}
      </div>
      {(step !== null || timer.isOn) && (
        <ActionBar label={t('workout.actions')}>
          {state === 'failed' && (
            <div className="basis-full">
              <Alert>{t('client.failed')}</Alert>
            </div>
          )}
          <Button look="action" className={`flex-1 md:flex-none ${BAR_BUTTON}`} onClick={timer.onOpen}>
            {t(timer.isOn ? 'endurance.toTimer' : 'endurance.startTimer')}
          </Button>
          {timer.isOn ? (
            <DiscardTimer className={`flex-1 md:flex-none ${BAR_BUTTON}`} onDiscard={timer.onDiscard} />
          ) : (
            step !== null && (
              <Button look="quiet" className={`flex-1 md:flex-none ${BAR_BUTTON}`} disabled={state === 'saving'} onClick={() => void save(step)}>
                {t('endurance.markDone')}
              </Button>
            )
          )}
        </ActionBar>
      )}
    </Page>
  )
}
