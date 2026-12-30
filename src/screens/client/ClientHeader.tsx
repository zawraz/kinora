import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Back } from '../../components/Back'
import { Title } from '../../components/Title'

/**
 * The top of a client's page, for their coach: the name, a line under it and "Back", which is
 * in the header on a phone. An `action`, a `Button` of the page, stands beside "Back", or below the line on a phone.
 */
export function ClientHeader({
  name,
  text,
  action,
  onBack,
}: {
  name: string | null
  text: string
  action?: ReactNode
  onBack: () => void
}) {
  const { t } = useTranslation()
  const back = <Back className="flex-none" onBack={onBack} />
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 md:flex-nowrap md:items-end">
      <div className="min-w-0 max-md:contents max-md:*:first:w-full">
        <Title>{name ?? t('home.noName')}</Title>
        <p className="min-w-0 pt-1 text-lg max-md:flex-1 md:text-2xl">{text}</p>
      </div>
      {action ? (
        <div className="flex flex-none flex-wrap gap-3 max-md:w-full max-md:pt-3">
          {action}
          {back}
        </div>
      ) : (
        back
      )}
    </div>
  )
}
