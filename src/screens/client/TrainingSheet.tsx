import { useMutation } from 'convex/react'
import { useTranslation } from 'react-i18next'

import { api } from '../../../convex/_generated/api'
import { Remove } from '../../components/Remove'
import type { PlanView } from '../../lib/plan'
import type { Training } from '../../lib/progress'
import { useWhileHere } from '../../lib/useWhileHere'
import { NameSheet } from '../NameSheet'

/** Adds a training, or changes the given one. */
export function TrainingSheet({
  plan,
  training,
  onClose,
}: {
  plan: PlanView
  training?: Training
  onClose: () => void
}) {
  const { t } = useTranslation()
  const create = useMutation(api.trainings.create)
  const rename = useMutation(api.trainings.rename)
  const remove = useMutation(api.trainings.remove)
  const close = useWhileHere(onClose)

  return (
    <NameSheet
      title={training ? training.name : t('client.newTraining')}
      label={t('client.trainingName')}
      initial={training?.name}
      onSave={async (name) => {
        await (training ? rename({ id: training.id, name }) : create({ plan: plan.of, name, step: plan.shown }))
      }}
      onClose={onClose}
    >
      {training && (
        <Remove
          label={t('client.removeTraining')}
          warning={t('client.removeTrainingWarning')}
          onRemove={async () => {
            await remove({ id: training.id })
            close()
          }}
        />
      )}
    </NameSheet>
  )
}
