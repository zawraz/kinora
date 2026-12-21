import { useMutation } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Id } from '../../../convex/_generated/dataModel'
import { api } from '../../../convex/_generated/api'
import { MAX_NAME } from '../../../convex/model/trainings'
import { Field } from '../../components/Field'
import { Remove } from '../../components/Remove'
import { SaveButtons } from '../../components/SaveButtons'
import { Sheet } from '../../components/Sheet'
import type { Training } from '../../lib/progress'
import { useSaving } from '../../lib/useSaving'

/** Adds a training, or changes the given one. */
export function TrainingSheet({
  clientId,
  training,
  onClose,
}: {
  clientId: Id<'users'>
  training?: Training
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(training?.name ?? '')
  const create = useMutation(api.trainings.create)
  const rename = useMutation(api.trainings.rename)
  const remove = useMutation(api.trainings.remove)
  const { save, state } = useSaving(async () => {
    await (training ? rename({ id: training.id, name }) : create({ clientId, name }))
    onClose()
  })

  return (
    <Sheet title={training ? training.name : t('client.newTraining')} keepOpen onClose={onClose}>
      <form
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <Field
          label={t('client.trainingName')}
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          pattern=".*\S.*"
          maxLength={MAX_NAME}
          autoFocus
        />
        <SaveButtons state={state} onCancel={onClose} />
      </form>
      {training && (
        <Remove
          label={t('client.removeTraining')}
          warning={t('client.removeTrainingWarning')}
          onRemove={async () => {
            await remove({ id: training.id })
            onClose()
          }}
        />
      )}
    </Sheet>
  )
}
