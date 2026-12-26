import { useMutation } from 'convex/react'
import { ChevronLeft } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Paces } from '../../../convex/model/endurance'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { EffortBlocks } from '../../components/EffortBlocks'
import { Runner } from '../../components/Runner'
import type { Endurance } from '../../lib/endurance'
import type { Training } from '../../lib/progress'
import { TRAINING_COLORS } from '../../lib/trainingColors'
import { useFit } from '../../lib/useFit'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'
import { Totals } from './DoneNumbers'
import { DoneRulers, type Numbers } from './DoneRulers'
import { PlannedFacts } from './EnduranceBox'

/** The endurance at the end of a strength training: its last card, after the exercises. */
export function SectionCard({
  training: { id, color },
  endurance: { parts, done, last },
  day,
  step,
  paces,
  onBack,
  onNext,
}: {
  training: Training
  endurance: Endurance
  /** The day it is for. */
  day: string
  step: string | null
  paces: Paces | undefined
  /** To the exercise before; none without any. */
  onBack?: () => void
  onNext: () => void
}) {
  const { t } = useTranslation()
  const { box, card } = useFit<HTMLDivElement, HTMLElement>()
  const [numbers, setNumbers] = useState<Numbers>({ meters: done?.meters, seconds: done?.seconds, pulse: done?.pulse })
  const saveDone = useMutation(api.endurance.save)
  const next = useWhileHere(onNext)
  const { save, state } = useSaving(async (step: string) => {
    await saveDone({ id, step, date: done?.date ?? day, done: { planned: done?.planned ?? parts, ...numbers }, isComplete: false })
    next()
  })
  // Parts done with the timer are corrected one by one, where it says how it went.
  const isTimed = !!done?.parts

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 md:gap-4 tiny:gap-2.5">
      <div ref={box} className="flex min-h-0 flex-1 flex-col motion-safe:animate-card">
        <article
          ref={card}
          className={`relative flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto slab p-4 md:gap-6 md:p-8 short:gap-3 short:p-3 short:md:gap-4 short:md:p-6 tight:max-md:gap-1.5 tight:max-md:p-2.5 ${TRAINING_COLORS[color]}`}
        >
          <h2 className="flex flex-none items-center gap-3 text-2xl font-extrabold md:text-4xl short:md:text-3xl tight:max-md:text-xl">
            <Runner className="size-8 flex-none md:size-10 tight:max-md:size-6" />
            {t('endurance.short')}
          </h2>
          <p className="flex flex-none flex-wrap items-center gap-x-4 gap-y-1 text-lg font-bold md:text-2xl tight:max-md:text-base">
            <PlannedFacts parts={parts} hasLevel />
          </p>
          <EffortBlocks parts={parts} className="h-10 flex-none tight:h-6" />
          {isTimed ? (
            <Totals done={done} />
          ) : (
            step !== null && (
              <div role="group" aria-label={t('endurance.howDidItGo')} className="flex flex-col gap-2 md:gap-4 tight:max-md:gap-1">
                <p aria-hidden className="font-semibold md:text-lg tight:max-md:text-sm">
                  {t('endurance.howDidItGo')}
                </p>
                <div className="grid gap-4 md:grid-cols-3 md:gap-8 short:gap-2 tight:max-md:gap-1">
                  <DoneRulers
                    planned={parts}
                    start={done ?? {}}
                    last={last}
                    paces={paces}
                    onChange={(fields) => setNumbers((before) => ({ ...before, ...fields }))}
                  />
                </div>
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
            {t('workout.finish')}
          </Button>
        ) : (
          <>
            <Button look="quiet" className="flex-none max-md:px-4!" onClick={onNext}>
              {t('workout.skip')}
            </Button>
            <Button look="action" className="flex-1 max-md:px-4!" disabled={state === 'saving'} onClick={() => void save(step)}>
              {t('endurance.done')}
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
