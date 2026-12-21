import { useTranslation } from 'react-i18next'
import type { useSaving } from '../lib/useSaving'
import { Alert } from './Alert'
import { Button } from './Button'

/** The end of a form: what went wrong, if anything, then saving and leaving without it. */
export function SaveButtons({ state, onCancel }: Pick<ReturnType<typeof useSaving>, 'state'> & { onCancel: () => void }) {
  const { t } = useTranslation()
  return (
    <>
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" look="action" className="flex-auto md:flex-none" disabled={state === 'saving'}>
          {t('client.save')}
        </Button>
        <Button look="quiet" className="flex-auto md:flex-none" onClick={onCancel}>
          {t('client.cancel')}
        </Button>
      </div>
    </>
  )
}
