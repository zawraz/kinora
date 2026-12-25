import { useTranslation } from 'react-i18next'
import type { useSaving } from '../lib/useSaving'
import { Alert } from './Alert'
import { Button } from './Button'

/** The end of a form: what went wrong, if anything, then saving and leaving without it. */
export function SaveButtons({
  state,
  onCancel,
  cancelLabel,
}: Pick<ReturnType<typeof useSaving>, 'state'> & {
  onCancel: () => void
  /** What leaving is called where "Cancel" would promise too much. */
  cancelLabel?: string
}) {
  const { t } = useTranslation()
  return (
    <>
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" look="action" className="flex-auto md:flex-none" disabled={state === 'saving'}>
          {t('client.save')}
        </Button>
        <Button look="quiet" className="flex-auto md:flex-none" onClick={onCancel}>
          {cancelLabel ?? t('client.cancel')}
        </Button>
      </div>
    </>
  )
}
