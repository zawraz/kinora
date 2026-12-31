import { useTranslation } from 'react-i18next'
import { Back } from '../../components/Back'

/** Instead of a client's page, when there is no such client or they are not this coach's. */
export function ClientNotFound({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation()
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 p-6 text-lg md:max-w-xl md:text-2xl">
      <p>{t('client.notFound')}</p>
      <Back onBack={onBack} />
    </main>
  )
}
