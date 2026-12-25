import { useQuery } from 'convex/react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { Message } from '../../components/Message'
import { Page, PageHeader } from '../../components/Page'
import { goBack } from '../../lib/path'
import { ClientHeader } from './ClientHeader'
import { ClientNotFound } from './ClientNotFound'
import { Weight } from './Weight'

/** A client's weight and sizes for their coach, who can enter them too. */
export function ClientMeasurements({ clientId }: { clientId: string }) {
  const { t } = useTranslation()
  const about = useQuery(api.weights.about, { clientId })
  if (about === undefined) return <Message>{t('backend.connecting')}</Message>
  if (about === null) return <ClientNotFound onBack={goBack} />
  return (
    <Page>
      <ClientHeader name={t('measurements.title')} text={about.name ?? t('home.noName')} onBack={goBack} />
      <Weight clientId={about.id} viewer="coach" firstName={about.firstName} />
    </Page>
  )
}

/** The client's own. */
export function Measurements({ clientId }: { clientId: Id<'users'> }) {
  const { t } = useTranslation()
  return (
    <Page>
      <PageHeader title={t('measurements.title')} />
      <Weight clientId={clientId} viewer="client" firstName={null} />
    </Page>
  )
}
