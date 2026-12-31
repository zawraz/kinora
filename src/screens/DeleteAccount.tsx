import { useTranslation } from 'react-i18next'
import { Alert } from '../components/Alert'
import { ArmedButton } from '../components/ArmedButton'
import { Sheet } from '../components/Sheet'

/** Says what goes with the account, and deletes it only on a second press. */
export function DeleteAccount({
  isCoach,
  clients,
  state,
  onDelete,
  onClose,
}: {
  isCoach: boolean
  /** How many clients would lose their coach. */
  clients: number
  state: 'idle' | 'saving' | 'failed'
  onDelete: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const isDeleting = state === 'saving'
  return (
    <Sheet title={t('account.delete')} onClose={onClose}>
      <div className="flex max-w-2xl flex-col gap-3 text-lg md:text-xl">
        <p>{t(isCoach ? 'account.coach' : 'account.client')}</p>
        {isCoach && clients > 0 && <p>{t('account.clients', { count: clients })}</p>}
        <p className="font-bold">{t('account.forever')}</p>
      </div>
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <ArmedButton
        look="dark"
        keepsSize
        className="md:self-start"
        label={t('account.delete')}
        armedLabel={t('home.deleteArmed')}
        disabled={isDeleting}
        onFire={onDelete}
      />
    </Sheet>
  )
}
