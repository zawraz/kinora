import { useQuery } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import type { Role } from '../../../convex/model/roles'
import type { Measure as MeasureName } from '../../../convex/model/sizes'
import { AreaHeader } from '../../components/Area'
import { Choice } from '../../components/Choice'
import { Connecting } from '../../components/Connecting'
import { Page } from '../../components/Page'
import { Said } from '../../components/Said'
import { clientPath, goBack, goTo, MEASURE, MEASUREMENTS, measurementsShown, SIZES, usePath } from '../../lib/path'
import { useUnsaved } from '../../lib/unsaved'
import type { GraphTime } from '../../lib/weights'
import { ClientConnecting, ClientHeader } from './ClientHeader'
import { ClientNotFound } from './ClientNotFound'
import { Measure } from './Measure'
import { Sizes } from './Sizes'
import { Weight } from './Weight'
import type { WeightDraft } from './WeightForm'

/**
 * What was chosen or set on the page, for whoever shows it. It stays while the page is open, also when
 * the other part or the cards for measuring take the place of the one it is in.
 */
function useKeptOnPage() {
  const [hidden, setHidden] = useState<MeasureName[]>([])
  const [time, setTime] = useState<GraphTime>('month')
  const [draft, setDraft] = useState<WeightDraft | null>(null)
  useUnsaved(draft !== null)
  /** What the cards have saved, for a screen reader. */
  const [said, setSaid] = useState('')
  return {
    said,
    onSaid: setSaid,
    sizes: { hidden, onHidden: setHidden },
    weight: { time, onTime: setTime, draft, onDraft: setDraft },
  }
}

/** A client's weight and sizes for their coach, who can enter them too. */
export function ClientMeasurements({ clientId }: { clientId: string }) {
  const { t } = useTranslation()
  const shown = measurementsShown(usePath())
  const kept = useKeptOnPage()
  const about = useQuery(api.weights.about, { clientId })
  if (about === undefined) return shown === 'measure' ? <Connecting /> : <ClientConnecting clientId={clientId} page="measurements" />
  if (about === null) return <ClientNotFound onBack={goBack} />
  const name = about.name ?? t('home.noName')
  const address = clientPath(clientId, 'measurements')
  return (
    <>
      <Said text={kept.said} />
      {shown === 'measure' ? (
        <Measure clientId={about.id} name={name} sizesPath={address + SIZES} onSaid={kept.onSaid} />
      ) : (
        <Page>
          <ClientHeader clientId={clientId} page="measurements" name={about.name} />
          <Views clientId={about.id} viewer="coach" firstName={about.firstName} address={address} kept={kept} />
        </Page>
      )}
    </>
  )
}

/** The client's own. */
export function Measurements({ clientId }: { clientId: Id<'users'> }) {
  const kept = useKeptOnPage()
  const shown = measurementsShown(usePath())
  return (
    <>
      <Said text={kept.said} />
      {shown === 'measure' ? (
        <Measure clientId={clientId} sizesPath={MEASUREMENTS + SIZES} onSaid={kept.onSaid} />
      ) : (
        <Page>
          <AreaHeader page="measurements" />
          <Views clientId={clientId} viewer="client" firstName={null} address={MEASUREMENTS} kept={kept} />
        </Page>
      )}
    </>
  )
}

const VIEWS = ['weight', 'sizes'] as const

/** The switch, and the weight or the sizes, whichever the address says, so that going back and reloading return to it. */
function Views({
  clientId,
  viewer,
  firstName,
  address,
  kept,
}: {
  clientId: Id<'users'>
  viewer: Role
  firstName: string | null
  /** Of the weight; that of the sizes begins with it. */
  address: string
  kept: ReturnType<typeof useKeptOnPage>
}) {
  const { t } = useTranslation()
  const shown = measurementsShown(usePath()) === 'sizes' ? 'sizes' : 'weight'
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
        <Weight clientId={clientId} viewer={viewer} firstName={firstName} {...kept.weight} />
      ) : (
        <Sizes
          clientId={clientId}
          viewer={viewer}
          firstName={firstName}
          {...kept.sizes}
          onMeasure={() => goTo(address + MEASURE)}
        />
      )}
    </>
  )
}
