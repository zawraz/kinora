import { useTranslation } from 'react-i18next'
import type { useSaving } from '../lib/useSaving'
import { Alert } from './Alert'
import { Button } from './Button'

/**
 * The end of a form: what went wrong, if anything, then saving, and leaving without it. A sheet has its cross
 * for leaving, so there only a step back within it needs a button.
 */
export function SaveButtons({
  state,
  onCancel,
  onBack,
}: Pick<ReturnType<typeof useSaving>, 'state'> & {
  /** Leaves the form, where it isn't in a sheet. */
  onCancel?: () => void
  /** Goes one step back within a sheet. */
  onBack?: () => void
}) {
  const { t } = useTranslation()
  return (
    <>
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" look="action" className="flex-auto md:flex-none" disabled={state === 'saving'}>
          {t('client.save')}
        </Button>
        {(onCancel ?? onBack) && (
          <Button look="quiet" className="flex-auto md:flex-none" onClick={onCancel ?? onBack}>
            {t(onCancel ? 'client.cancel' : 'sheet.back')}
          </Button>
        )}
      </div>
    </>
  )
}
