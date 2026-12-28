import { useMutation } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { useRef } from 'react'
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
import type { ClientPage, Training } from '../../lib/progress'
import { forgetDoneDraft, useDoneDraft } from '../../lib/useDoneDraft'
import { useOnce } from '../../lib/useOnce'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'
import { DiscardTimer } from './DiscardTimer'
import { DoneRulers } from './DoneRulers'
import { PlannedCard } from './PlannedCard'
import { RulerForm } from './RulerForm'

/** The live timer, as the screens that lead to it see it. */
export type Timer = {
  /** It was started, and what it has isn't sent yet. */
  isOn: boolean
  /** Starts it, or goes back to the one that is on. */
  onOpen: () => void
  onDiscard: () => void
}

/** What the server said about a result it has saved. */
export type Saved = FunctionReturnType<typeof api.endurance.save>

/** An endurance training as the client opens it: what is planned, and one tap to say it is done. */
export function RunScreen({
  training: { id, name },
  endurance: { parts, last },
  step,
  paces,
  tests,
  timer,
  onSaved,
}: {
  training: Training
  endurance: Endurance
  /** The step the client is at; null when their cycle is over. */
  step: string | null
  paces: ClientPage['paces']
  tests: ClientPage['tests']
  timer: Timer
  onSaved: (saved: Saved) => void
}) {
  const { t } = useTranslation()
  const { numbers, change } = useDoneDraft(id, step, null)
  const form = useRef<HTMLFormElement>(null)
  /** Goes on unless a typed number can't be true, which the browser then says. */
  const isRight = () => form.current?.reportValidity() ?? true
  const leave = useWhileHere(onSaved)
  const saveDone = useMutation(api.endurance.save)
  const { save, state } = useSaving(async (step: string) => {
    const saved = await saveDone({ id, step, date: today(), done: { planned: parts, ...numbers }, isComplete: true })
    forgetDoneDraft(id, step)
    leave(saved)
  })
  const send = useOnce(save)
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
              <RulerForm key={step} form={form} className="flex flex-col gap-4">
                <DoneRulers planned={parts} start={numbers} last={last} paces={paces} tests={tests} onChange={change} />
              </RulerForm>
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
          <Button look="action" className={`flex-1 md:flex-none ${BAR_BUTTON}`} onClick={() => isRight() && timer.onOpen()}>
            {t(timer.isOn ? 'endurance.toTimer' : 'endurance.startTimer')}
          </Button>
          {timer.isOn ? (
            <DiscardTimer className={`flex-1 md:flex-none ${BAR_BUTTON}`} onDiscard={timer.onDiscard} />
          ) : (
            step !== null && (
              <Button look="quiet" className={`flex-1 md:flex-none ${BAR_BUTTON}`} disabled={state === 'saving'} onClick={() => isRight() && void send(step)}>
                {t('endurance.markDone')}
              </Button>
            )
          )}
        </ActionBar>
      )}
    </Page>
  )
}
