import { useTranslation } from 'react-i18next'
import { Button } from '../../components/Button'
import { Title } from '../../components/Title'

/**
 * The top of a client's page, for their coach: the name, a line under it and "Back". On a phone the
 * button is smaller and beside that line.
 */
export function ClientHeader({ name, text, onBack }: { name: string | null; text: string; onBack: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 md:flex-nowrap md:items-end">
      <div className="min-w-0 max-md:contents max-md:*:first:w-full">
        <Title>{name ?? t('home.noName')}</Title>
        <p className="min-w-0 pt-1 text-lg max-md:flex-1 md:text-2xl">{text}</p>
      </div>
      <Button look="quiet" className="flex-none max-md:min-h-11 max-md:px-4 max-md:text-base" onClick={onBack}>
        {t('client.back')}
      </Button>
    </div>
  )
}
