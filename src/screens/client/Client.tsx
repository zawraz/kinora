import { useQuery } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Id } from '../../../convex/_generated/dataModel'
import { api } from '../../../convex/_generated/api'
import { MAX_TRAININGS } from '../../../convex/model/trainings'
import { Button } from '../../components/Button'
import { Message } from '../../components/Message'
import { Title } from '../../components/Title'
import { currentLanguage } from '../../i18n'
import { formatWeek, today, weekStart } from '../../lib/dates'
import { goBack } from '../../lib/path'
import type { ClientPage } from '../../lib/progress'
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

/** A client as their coach sees them: the week on the body map, and every training with its progress. */
export function Client({ id }: { id: string }) {
  const { t } = useTranslation()
  const week = weekStart(today())
  const client = useQuery(api.trainings.ofClient, { clientId: id, weekStart: week })
  const [open, setOpen] = useState<Open | null>(null)

  if (client === undefined) return <Message>{t('backend.connecting')}</Message>
  if (client === null) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 p-6 text-lg md:max-w-xl md:text-2xl">
        <p>{t('client.notFound')}</p>
        <Button look="quiet" onClick={goBack}>
          {t('client.back')}
        </Button>
      </main>
    )
  }

  const { trainings } = client
  return (
    <main className="mx-auto flex w-full max-w-[100rem] flex-1 min-[150rem]:max-w-[132rem] flex-col gap-6 p-6 md:gap-8 md:px-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <Title>{client.name ?? t('home.noName')}</Title>
          <p className="pt-1 text-lg md:text-2xl">{t('client.week', { week: formatWeek(week, currentLanguage()) })}</p>
        </div>
        <Button look="quiet" onClick={goBack}>
          {t('client.back')}
        </Button>
      </div>
      <div className="flex flex-col gap-8 lg:flex-row-reverse lg:gap-12">
        <WeekMap client={client} />
        <section className="flex min-w-0 flex-1 flex-col gap-4">
          <h2 className="text-2xl font-bold md:text-3xl">{t('client.trainings')}</h2>
          {trainings.length === 0 && (
            <p className="rounded-3xl bg-card-a p-6 text-lg md:p-10 md:text-2xl">{t('client.noTrainings')}</p>
          )}
          <div className="grid items-start gap-4 xl:grid-cols-2 min-[150rem]:grid-cols-3">
            {trainings.map((training) => (
              <TrainingCard key={training.id} training={training} week={week} onOpen={setOpen} />
            ))}
          </div>
          {trainings.length < MAX_TRAININGS && (
            <Button look="action" className="md:self-start" onClick={() => setOpen({ kind: 'newTraining' })}>
              {t('client.addTraining')}
            </Button>
          )}
        </section>
      </div>
      {open && <OpenSheet client={client} open={open} onClose={() => setOpen(null)} />}
    </main>
  )
}

/** The open sheet; nothing when what it was about is gone. */
function OpenSheet({ client, open, onClose }: { client: ClientPage; open: Open; onClose: () => void }) {
  switch (open.kind) {
    case 'exercise': {
      const exercise = client.trainings.flatMap(({ exercises }) => exercises).find(({ id }) => id === open.id)
      return exercise ? <ExerciseSheet exercise={exercise} onClose={onClose} /> : null
    }
    case 'newExercise':
      return <NewExerciseSheet trainingId={open.trainingId} onClose={onClose} />
    case 'training': {
      const training = client.trainings.find(({ id }) => id === open.id)
      return training ? <TrainingSheet clientId={client.id} training={training} onClose={onClose} /> : null
    }
    case 'newTraining':
      return <TrainingSheet clientId={client.id} onClose={onClose} />
  }
}
