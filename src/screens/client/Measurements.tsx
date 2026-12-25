import { useQuery } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import type { Role } from '../../../convex/model/roles'
import type { Measure as MeasureName } from '../../../convex/model/sizes'
import { Choice } from '../../components/Choice'
import { Message } from '../../components/Message'
import { Page, PageHeader } from '../../components/Page'
import { clientPath, goBack, goTo, MEASURE, MEASUREMENTS, measurementsShown, SIZES, usePath } from '../../lib/path'
import { ClientHeader } from './ClientHeader'
import { ClientNotFound } from './ClientNotFound'
import { Measure } from './Measure'
import { Sizes } from './Sizes'
import { Weight } from './Weight'

/** A client's weight and sizes for their coach, who can enter them too. */
export function ClientMeasurements({ clientId }: { clientId: string }) {
  const { t } = useTranslation()
  const shown = measurementsShown(usePath())
  const about = useQuery(api.weights.about, { clientId })
  if (about === undefined) return <Message>{t('backend.connecting')}</Message>
  if (about === null) return <ClientNotFound onBack={goBack} />
  const name = about.name ?? t('home.noName')
  const address = clientPath(clientId, 'measurements')
  if (shown === 'measure') return <Measure clientId={about.id} name={name} sizesPath={address + SIZES} />
  return (
    <Page>
      <ClientHeader name={t('measurements.title')} text={name} onBack={goBack} />
      <Views clientId={about.id} viewer="coach" firstName={about.firstName} address={address} />
    </Page>
  )
}

/** The client's own. */
export function Measurements({ clientId }: { clientId: Id<'users'> }) {
  const { t } = useTranslation()
  if (measurementsShown(usePath()) === 'measure') return <Measure clientId={clientId} sizesPath={MEASUREMENTS + SIZES} />
  return (
    <Page>
      <PageHeader title={t('measurements.title')} />
      <Views clientId={clientId} viewer="client" firstName={null} address={MEASUREMENTS} />
    </Page>
  )
}

const VIEWS = ['weight', 'sizes'] as const

/** The switch, and the weight or the sizes, whichever the address says, so that going back and reloading return to it. */
function Views({
  clientId,
  viewer,
  firstName,
  address,
}: {
  clientId: Id<'users'>
  viewer: Role
  firstName: string | null
  /** Of the weight; that of the sizes begins with it. */
  address: string
}) {
  const { t } = useTranslation()
  const shown = measurementsShown(usePath()) === 'sizes' ? 'sizes' : 'weight'
  // Kept here while the page is open, also when the weight is looked at in between.
  const [hidden, setHidden] = useState<MeasureName[]>([])
  return (
    <>
      <Choice
        label={t('measurements.shown')}
        options={VIEWS.map((value) => ({ value, label: t(`measurements.views.${value}`) }))}
        value={shown}
        // Not a step of its own for "Back", which leaves the page.
        onChange={(view) => goTo(view === 'sizes' ? address + SIZES : address, { replace: true })}
      />
      {shown === 'weight' ? (
        <Weight clientId={clientId} viewer={viewer} firstName={firstName} />
      ) : (
        <Sizes
          clientId={clientId}
          viewer={viewer}
          firstName={firstName}
          hidden={hidden}
          onHidden={setHidden}
          onMeasure={() => goTo(address + MEASURE)}
        />
      )}
    </>
  )
}
