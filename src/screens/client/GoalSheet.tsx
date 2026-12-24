import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MAX_GOAL, MAX_GOALS } from '../../../convex/model/goals'
import { Alert } from '../../components/Alert'
import { Field } from '../../components/Field'
import { Remove } from '../../components/Remove'
import { SaveButtons } from '../../components/SaveButtons'
import { Sheet } from '../../components/Sheet'
import { isTooManyGoals } from '../../lib/goals'
import { useSaving } from '../../lib/useSaving'

/** The coach's form for a new goal, or for changing one, which can also be deleted there (`onRemove`). */
export function GoalSheet({
  initial = '',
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
  const [text, setText] = useState(initial)
  const [isFull, setIsFull] = useState(false)
  const { save, state } = useSaving(async () => {
    setIsFull(false)
    try {
      await onSave(text)
    } catch (error) {
      if (!isTooManyGoals(error)) throw error
      setIsFull(true)
      return
    }
    onClose()
  })
  return (
    <Sheet title={t(onRemove ? 'goals.changeTitle' : 'goals.add')} keepOpen onClose={onClose}>
      <form
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          if (state !== 'saving') void save()
        }}
      >
        <Field
          label={t('goals.text')}
          value={text}
          onChange={(event) => setText(event.target.value)}
          required
          pattern=".*\S.*"
          maxLength={MAX_GOAL}
          autoFocus
        />
        {isFull && <Alert>{t('goals.tooMany', { number: MAX_GOALS })}</Alert>}
        <SaveButtons state={state} onCancel={onClose} />
      </form>
      {onRemove && (
        <Remove
          label={t('goals.remove')}
          warning={t('goals.removeWarning')}
          onRemove={async () => {
            await onRemove()
            onClose()
          }}
        />
      )}
    </Sheet>
  )
}
