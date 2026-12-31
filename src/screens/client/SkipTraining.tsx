import { useMutation } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Id } from '../../../convex/_generated/dataModel'
import { api } from '../../../convex/_generated/api'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { today } from '../../lib/dates'
import { useMoves } from '../../lib/moves'
import { forgetDoneDraft } from '../../lib/useDoneDraft'
import { useSaving } from '../../lib/useSaving'

/**
 * Leaves a training out of the current step, after a second press: the last one finishes the step.
 * With `onCancel`, the first press was elsewhere.
 */
export function SkipTraining({ id, step, onCancel }: { id: Id<'trainings'>; step: string; onCancel?: () => void }) {
  const { t } = useTranslation()
  const [isAsking, setIsAsking] = useState(!!onCancel)
  const skip = useMutation(api.trainings.skip)
  const { save, state } = useSaving(async () => {
    await skip({ id, step, date: today() })
    forgetDoneDraft(id, step)
    stop()
  })
  const move = useMoves()
  const ask = (isAsking: boolean) => {
    move()
    setIsAsking(isAsking)
  }
  const stop = () => (onCancel ? onCancel() : ask(false))

  if (!isAsking) {
    return (
      <Button look="quiet" className="flex-1 bg-white/70!" onClick={() => ask(true)}>
        {t('cycle.skip')}
      </Button>
    )
  }
  return (
    <div className="flex w-full flex-col gap-3">
      <Alert>{t(state === 'failed' ? 'client.failed' : 'cycle.skipWarning')}</Alert>
      <div className="flex flex-wrap gap-3 *:flex-auto">
        <Button disabled={state === 'saving'} onClick={() => void save()}>
          {t('cycle.skip')}
        </Button>
        <Button look="quiet" onClick={stop}>
          {t('client.cancel')}
        </Button>
      </div>
    </div>
  )
}
