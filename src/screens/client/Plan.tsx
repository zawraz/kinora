import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Id } from '../../../convex/_generated/dataModel'
import type { Role } from '../../../convex/model/roles'
import { MAX_TRAININGS } from '../../../convex/model/trainings'
import { Button } from '../../components/Button'
import { Sheet } from '../../components/Sheet'
import type { ClientPage, Training } from '../../lib/progress'
import { Comments } from './Comments'
import { CycleBar } from './CycleBar'
import { ExerciseSheet, NewExerciseSheet } from './ExerciseSheet'
import { TrainingCard } from './TrainingCard'
import { TrainingSheet } from './TrainingSheet'
import { WeekMap } from './WeekMap'

/** What is open over the page. Ids only: what they name comes from the page's live data. */
export type Open =
  | { kind: 'exercise'; id: Id<'exercises'> }
  | { kind: 'newExercise'; trainingId: Id<'trainings'> }
  | { kind: 'training'; id: Id<'trainings'> }
  | { kind: 'newTraining' }
  | { kind: 'comments'; id: Id<'trainings'> }

/**
 * The client's trainings and their week on the body map. The coach can change the plan here, the
 * client starts a training; both enter results.
 */
export function Plan({ client, week }: { client: ClientPage; week: string }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState<Open | null>(null)
  const { trainings, viewer } = client
  const isCoach = viewer === 'coach'

  const trainingList = (
    <section key="trainings" className="flex min-w-0 flex-1 flex-col gap-4">
      <h2 className="text-2xl font-bold md:text-3xl">{t('client.trainings')}</h2>
      {trainings.length > 0 && <CycleBar client={client} />}
      {trainings.length === 0 && (
        <p className="rounded-3xl bg-card-a p-6 text-lg md:p-10 md:text-2xl">{t('client.noTrainings')}</p>
      )}
      <div className="grid items-start gap-4 xl:grid-cols-2 min-[150rem]:grid-cols-3">
        {trainings.map((training) => (
          <TrainingCard key={training.id} training={training} viewer={viewer} week={week} step={client.current} onOpen={setOpen} />
        ))}
      </div>
      {isCoach && trainings.length < MAX_TRAININGS && (
        <Button look="action" className="md:self-start" onClick={() => setOpen({ kind: 'newTraining' })}>
          {t('client.addTraining')}
        </Button>
      )}
    </section>
  )
  const map = <WeekMap key="map" client={client} />

  return (
    <>
      {/* On a phone the coach sees the week first, and the client what to do next. */}
      <div className={`flex flex-col gap-8 lg:gap-12 ${isCoach ? 'lg:flex-row-reverse' : 'lg:flex-row'}`}>
        {isCoach ? [map, trainingList] : [trainingList, map]}
      </div>
      {open && <OpenSheet client={client} open={open} onClose={() => setOpen(null)} />}
    </>
  )
}

/** The open sheet; nothing when what it was about is gone. */
function OpenSheet({ client, open, onClose }: { client: ClientPage; open: Open; onClose: () => void }) {
  const { trainings, viewer } = client
  switch (open.kind) {
    case 'exercise': {
      const training = trainings.find(({ exercises }) => exercises.some(({ id }) => id === open.id))
      const exercise = training?.exercises.find(({ id }) => id === open.id)
      return training && exercise ? (
        <ExerciseSheet trainingId={training.id} exercise={exercise} viewer={viewer} onClose={onClose} />
      ) : null
    }
    case 'newExercise':
      return <NewExerciseSheet trainingId={open.trainingId} onClose={onClose} />
    case 'training': {
      const training = trainings.find(({ id }) => id === open.id)
      return training ? <TrainingSheet clientId={client.id} training={training} onClose={onClose} /> : null
    }
    case 'newTraining':
      return <TrainingSheet clientId={client.id} onClose={onClose} />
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
