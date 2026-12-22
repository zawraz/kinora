import { useMutation } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import type { Role } from '../../../convex/model/roles'
import { MAX_TRAININGS } from '../../../convex/model/trainings'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { Sheet } from '../../components/Sheet'
import { hasTrainings, isPrepared, type PlanView } from '../../lib/plan'
import type { Training } from '../../lib/progress'
import { useSaving } from '../../lib/useSaving'
import { Comments } from './Comments'
import { CycleBar } from './CycleBar'
import { ExerciseSheet, NewExerciseSheet } from './ExerciseSheet'
import { StepPicker } from './StepPicker'
import { TrainingCard } from './TrainingCard'
import { TrainingSheet } from './TrainingSheet'

/** What is open over the page. Ids only: what they name comes from the page's live data. */
export type Open =
  | { kind: 'exercise'; id: Id<'exercises'> }
  | { kind: 'newExercise'; trainingId: Id<'trainings'> }
  | { kind: 'training'; id: Id<'trainings'> }
  | { kind: 'newTraining' }
  | { kind: 'comments'; id: Id<'trainings'> }

/** A plan's cycle and trainings. The coach changes them here, the client starts one. */
export function TrainingList({
  plan,
  week,
  onShow,
}: {
  plan: PlanView
  week: string
  /** Shows another step of the plan. */
  onShow: (step: string) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState<Open | null>(null)
  const { cycle, steps, trainings, viewer, current, shown } = plan
  const isPeriodized = cycle.kind === 'periodized'
  const place = steps.findIndex(({ key }) => key === shown)
  const isPast = isPeriodized && !!steps[place]?.finishedOn

  return (
    <section className="flex min-w-0 flex-1 flex-col gap-4">
      <h2 className="text-2xl font-bold md:text-3xl">{t('client.trainings')}</h2>
      {(hasTrainings(plan) || isPrepared(plan)) && <CycleBar plan={plan} />}
      <StepPicker plan={plan} onShow={onShow} />
      {trainings.length === 0 && (
        <p className="rounded-3xl bg-card-a p-6 text-lg md:p-10 md:text-2xl">
          {t(!isPeriodized ? 'client.noTrainings' : viewer === 'coach' ? 'cycle.emptyWeek' : 'cycle.emptyWeekForClient')}
        </p>
      )}
      {viewer === 'coach' && isPeriodized && trainings.length === 0 && !isPast && !!steps[place - 1]?.trainings && (
        <CopyPrevious plan={plan} />
      )}
      <div className="grid items-start gap-4 md:grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))]">
        {trainings.map((training) => (
          <TrainingCard
            key={training.id}
            training={training}
            viewer={viewer}
            week={week}
            step={current === shown ? current : null}
            isPrepared={isPrepared(plan)}
            onOpen={setOpen}
          />
        ))}
      </div>
      {viewer === 'coach' && !isPast && trainings.length < MAX_TRAININGS && (
        <Button
          look={isPrepared(plan) || (isPeriodized && trainings.length === 0) ? 'quiet' : 'action'}
          className="md:self-start"
          onClick={() => setOpen({ kind: 'newTraining' })}
        >
          {t('client.addTraining')}
        </Button>
      )}
      {open && <OpenSheet plan={plan} open={open} onClose={() => setOpen(null)} />}
    </section>
  )
}

/** Fills an empty week with the trainings of the one before it, to change from there. */
function CopyPrevious({ plan: { of, shown } }: { plan: PlanView }) {
  const { t } = useTranslation()
  const copy = useMutation(api.trainings.copyPrevious)
  const { save, state } = useSaving(async () => void (await copy({ plan: of, step: shown })))
  return (
    <>
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <Button look="action" className="md:self-start" disabled={state === 'saving'} onClick={() => void save()}>
        {t('cycle.copyPrevious')}
      </Button>
    </>
  )
}

/** The open sheet; nothing when what it was about is gone. */
function OpenSheet({ plan, open, onClose }: { plan: PlanView; open: Open; onClose: () => void }) {
  const { trainings, viewer } = plan
  switch (open.kind) {
    case 'exercise': {
      const training = trainings.find(({ exercises }) => exercises.some(({ id }) => id === open.id))
      const exercise = training?.exercises.find(({ id }) => id === open.id)
      return training && exercise ? (
        <ExerciseSheet
          trainingId={training.id}
          exercise={exercise}
          viewer={viewer}
          isPrepared={isPrepared(plan)}
          onClose={onClose}
        />
      ) : null
    }
    case 'newExercise':
      return <NewExerciseSheet trainingId={open.trainingId} onClose={onClose} />
    case 'training': {
      const training = trainings.find(({ id }) => id === open.id)
      return training ? <TrainingSheet plan={plan} training={training} onClose={onClose} /> : null
    }
    case 'newTraining':
      return <TrainingSheet plan={plan} onClose={onClose} />
    case 'comments': {
      const training = trainings.find(({ id }) => id === open.id)
      return training ? <CommentsSheet training={training} viewer={viewer} onClose={onClose} /> : null
    }
  }
}

function CommentsSheet({ training, viewer, onClose }: { training: Training; viewer: Role; onClose: () => void }) {
  const [isWriting, setIsWriting] = useState(false)
  return (
    <Sheet title={training.name} keepOpen={isWriting} onClose={onClose}>
      <Comments trainingId={training.id} viewer={viewer} onWriting={setIsWriting} />
    </Sheet>
  )
}
