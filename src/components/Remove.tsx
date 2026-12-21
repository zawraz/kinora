import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSaving } from '../lib/useSaving'
import { Alert } from './Alert'
import { Button } from './Button'

/** A button that says what will be lost, and removes only after a second press. */
export function Remove({ label, warning, onRemove }: { label: string; warning: string; onRemove: () => Promise<unknown> }) {
  const { t } = useTranslation()
  const [isAsking, setIsAsking] = useState(false)
  const { save: remove, state } = useSaving(onRemove)

  if (!isAsking) {
    return (
      <Button look="quiet" className="self-start" onClick={() => setIsAsking(true)}>
        {label}
      </Button>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      <Alert>{state === 'failed' ? t('client.failed') : warning}</Alert>
      <div className="flex flex-wrap gap-3">
        <Button disabled={state === 'saving'} onClick={() => void remove()}>
          {label}
        </Button>
        <Button look="quiet" onClick={() => setIsAsking(false)}>
          {t('client.keep')}
        </Button>
      </div>
    </div>
  )
}
