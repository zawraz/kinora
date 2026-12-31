import { useMutation } from 'convex/react'
import { ChevronLeft } from 'lucide-react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Paces } from '../../../convex/model/endurance'
import type { LevelTests } from '../../../convex/model/tests'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { EffortBlocks } from '../../components/EffortBlocks'
import { Moving } from '../../components/Moving'
import { Runner } from '../../components/Runner'
import type { Endurance } from '../../lib/endurance'
import { MOVES } from '../../lib/moves'
import type { Training } from '../../lib/progress'
import { TRAINING_COLORS } from '../../lib/trainingColors'
import { forgetDoneDraft, useDoneDraft } from '../../lib/useDoneDraft'
import { useFit } from '../../lib/useFit'
import { useOnce } from '../../lib/useOnce'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'
import { Totals } from './DoneNumbers'
import { DiscardTimer } from './DiscardTimer'
import { DoneRulers } from './DoneRulers'
import { PlannedFacts } from './EnduranceBox'
import { RulerForm } from './RulerForm'
import type { Timer } from './RunScreen'

const TIMER_BUTTON = 'short:min-h-12 tight:max-md:min-h-10 max-md:px-4!'

/** The endurance in a strength training: a card in its place among the exercises. */
export function SectionCard({
  training: { id, color },
  endurance: { parts, done, last },
  day,
  step,
  paces,
  tests,
  timer,
  onBack,
  isLast,
  onNext,
  onSkip,
}: {
  training: Training
  endurance: Endurance
  /** The day it is for. */
  day: string
  step: string | null
  paces: Paces | undefined
  tests: LevelTests | undefined
  timer: Timer
  /** Whether nothing is still to do after it. */
  isLast: boolean
  /** To the exercise before; none without any. */
  onBack?: () => void
  onNext: () => void
  /** The same, without doing it. */
  onSkip: () => void
}) {
  const { t } = useTranslation()
  const { box, card } = useFit<HTMLDivElement, HTMLElement>()
  const { numbers, change } = useDoneDraft(id, step, done)
  const form = useRef<HTMLFormElement>(null)
  /** Goes on unless a typed number can't be true, which the browser then says. */
  const isRight = () => form.current?.reportValidity() ?? true
  const saveDone = useMutation(api.endurance.save)
  const next = useWhileHere(onNext)
  const { save, state } = useSaving(async (step: string) => {
    await saveDone({ id, step, date: done?.date ?? day, done: { planned: done?.planned ?? parts, ...numbers }, isComplete: false })
    forgetDoneDraft(id, step)
    next()
  })
  const send = useOnce(save)
  // Parts done with the timer are corrected one by one, where it says how it went.
  const isTimed = !!done?.parts

  return (
    <Moving only={MOVES} className="flex min-h-0 flex-1 flex-col gap-3 md:gap-4 tiny:gap-2.5">
      <div ref={box} className="flex min-h-0 flex-1 flex-col motion-safe:animate-card">
        <article
          ref={card}
          className={`relative flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto slab p-4 md:gap-6 md:p-8 short:gap-2 short:p-3 short:md:gap-4 short:md:p-6 tight:max-md:gap-1 tight:max-md:px-2.5 tight:max-md:py-1.5 ${TRAINING_COLORS[color]}`}
        >
          <h2 className="flex flex-none items-center gap-3 text-2xl font-extrabold md:text-4xl short:md:text-3xl tight:max-md:text-xl">
            <Runner className="size-8 flex-none md:size-10 tight:max-md:size-6" />
            {t('endurance.short')}
          </h2>
          <p className="flex flex-none flex-wrap items-center gap-x-4 gap-y-1 text-lg font-bold md:text-2xl tight:max-md:gap-y-0 tight:max-md:text-base">
            <PlannedFacts parts={parts} hasLevel />
          </p>
          <EffortBlocks parts={parts} className="h-10 flex-none short:max-md:h-7 tight:max-md:h-3" />
          {(timer.isOn || (!done && step !== null)) && (
            <div className="flex flex-none flex-wrap gap-3 max-md:*:flex-1">
              <Button look="action" className={TIMER_BUTTON} onClick={() => isRight() && timer.onOpen()}>
                {t(timer.isOn ? 'endurance.toTimer' : 'endurance.startTimer')}
              </Button>
              {timer.isOn && <DiscardTimer className={TIMER_BUTTON} onDiscard={timer.onDiscard} />}
            </div>
          )}
          {isTimed ? (
            <Totals done={done} />
          ) : (
            step !== null &&
            !timer.isOn && (
              <div role="group" aria-label={t('endurance.howDidItGo')} className="flex flex-col gap-2 md:gap-4 short:max-md:gap-0 tight:max-md:gap-0">
                <p aria-hidden className="font-semibold md:text-lg tight:max-md:text-sm">
                  {t('endurance.howDidItGo')}
                </p>
                <RulerForm key={step} form={form} className="grid gap-4 md:grid-cols-3 md:gap-8 short:gap-1 tight:max-md:gap-0">
                  <DoneRulers planned={parts} start={numbers} last={last} paces={paces} tests={tests} onChange={change} />
                </RulerForm>
              </div>
            )
          )}
        </article>
      </div>
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <div className="flex flex-none gap-3 tiny:max-md:[&>button]:min-h-12 short:md:[&>button]:min-h-14">
        {onBack && (
          <Button look="quiet" aria-label={t('workout.previous')} className="flex-none px-4!" onClick={onBack}>
            <ChevronLeft aria-hidden className="size-6" />
          </Button>
        )}
        {isTimed || step === null ? (
          <Button look="action" className="flex-1" onClick={onNext}>
            {t(isLast ? 'workout.finish' : 'workout.next')}
          </Button>
        ) : (
          <>
            <Button look="quiet" className="flex-none max-md:px-4!" onClick={onSkip}>
              {t('workout.skip')}
            </Button>
            {!timer.isOn && (
              <Button look="action" className="flex-1 max-md:px-4!" disabled={state === 'saving'} onClick={() => isRight() && void send(step)}>
                {t('endurance.done')}
              </Button>
            )}
          </>
        )}
      </div>
    </Moving>
  )
}
