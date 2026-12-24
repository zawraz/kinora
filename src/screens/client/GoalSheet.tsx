import { useTranslation } from 'react-i18next'
import { MAX_GOAL } from '../../../convex/model/goals'
import { Remove } from '../../components/Remove'
import { goalProblem } from '../../lib/goals'
import { useWhileHere } from '../../lib/useWhileHere'
import { NameSheet } from '../NameSheet'

/** The coach's form for a new goal, or for changing one, which can also be deleted there (`onRemove`). */
export function GoalSheet({
  initial,
  onSave,
  onRemove,
  onClose,
}: {
  initial?: string
  onSave: (text: string) => Promise<unknown>
  onRemove?: () => Promise<unknown>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const close = useWhileHere(onClose)
  return (
    <NameSheet
      title={t(onRemove ? 'goals.changeTitle' : 'goals.add')}
      label={t('goals.text')}
      initial={initial}
      maxLength={MAX_GOAL}
      problemOf={(error) => goalProblem(error, t)}
      onSave={onSave}
      onClose={onClose}
    >
      {onRemove && (
        <Remove
          label={t('goals.remove')}
          warning={t('goals.removeWarning')}
          onRemove={async () => {
            await onRemove()
            close()
          }}
        />
      )}
    </NameSheet>
  )
}
