import { useTranslation } from 'react-i18next'
import { usePutHeaderBack } from '../lib/headerBack'
import { Button } from './Button'

/** "Back" of a screen deeper in the app: here from a tablet up, and in the header on a phone. */
export function Back({ onBack, className = '' }: { onBack: () => void; className?: string }) {
  const { t } = useTranslation()
  usePutHeaderBack(onBack)
  return (
    <Button look="quiet" className={`max-md:hidden ${className}`} onClick={onBack}>
      {t('client.back')}
    </Button>
  )
}
