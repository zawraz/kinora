import { useQuery } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { Connecting } from '../../components/Connecting'
import { Page } from '../../components/Page'
import { weekStart } from '../../lib/dates'
import { clientPath, enduranceStart, goTo, HOME, keptDraft, openedEndurance, openedRecordings, usePath } from '../../lib/path'
import { hasTrainings, planOfClient, type KeptEndurance } from '../../lib/plan'
import { usePlanReminder } from '../../lib/planReminder'
import type { ClientPage } from '../../lib/progress'
import { useKept } from '../../lib/useKept'
import { useToday } from '../../lib/useToday'
import { EnduranceScreen } from '../endurance/EnduranceScreen'
import { NewPlan } from '../NewPlan'
import { ClientPicker } from '../PreparedPlan'
import { LostChanges, UnsavedBar, UnsavedSheet } from './UnsavedPlan'
import { ClientNotFound } from './ClientNotFound'
import { Plan } from './Plan'
import { PlanHeader } from './PlanHeader'
import { PreparedNotice } from './PreparedNotice'

/** A client's plan as their coach sees it, or the form for endurance in it. */
export function Client({ id }: { id: string }) {
  const { t } = useTranslation()
  const week = weekStart(useToday())
  // The week a recording is in, when a client's card led here.
  const path = usePath()
  const opened = openedRecordings(path)
  const endurance = openedEndurance(path)
  const [step, setStep] = useState(() => (endurance ? enduranceStart().step : (keptDraft<KeptEndurance>()?.step ?? opened?.step)))
  const client = useKept(useQuery(api.trainings.ofClient, { clientId: id, weekStart: week, step }))

  const hasReview = !!useQuery(api.reviews.queue)?.some(({ clientId }) => clientId === id)
  const reminder = usePlanReminder(endurance ? 'endurance' : 'plan', client ? client.unsaved !== null : undefined)

  if (client === undefined) return <Connecting />
  if (client === null) return <ClientNotFound onBack={() => goTo(HOME)} />

  if (endurance) {
    const who = client.name ?? t('home.noName')
    return <EnduranceScreen plan={planOfClient(client)} who={who} home={clientPath(id, 'plan')} opened={endurance} />
  }
  return (
    <Page
      // On a phone the plan is as tall as the room for it, so that only the training scrolls.
      className={`${client.unsaved ? 'max-lg:h-auto max-lg:min-h-210' : 'max-lg:h-[calc(100dvh-var(--spacing-header)-var(--footer))]'} max-lg:[interpolate-size:allow-keywords] motion-safe:max-lg:transition-[height] motion-safe:max-lg:duration-(--time-close) motion-safe:max-lg:ease-glide max-lg:flex-none max-lg:gap-3 max-lg:overflow-y-auto max-lg:py-3`}
    >
      <CurrentPlan client={client} hasReview={hasReview} onShow={setStep} recordingsOf={opened?.exerciseId} />
      <UnsavedBar client={client} onShow={reminder.open} />
      {/* One sheet at a time: a client's recordings, opened from elsewhere, come first. */}
      {reminder.isOpen && !opened && client.unsaved && (
        <UnsavedSheet client={client} unsaved={client.unsaved} onClose={reminder.close} />
      )}
    </Page>
  )
}

/** What the client trains now, and what is prepared for them or still has to be. */
function CurrentPlan({
  client,
  hasReview,
  onShow,
  recordingsOf,
}: {
  client: ClientPage
  hasReview: boolean
  onShow: (step: string) => void
  /** The exercise open at its recordings, by the address. */
  recordingsOf?: string
}) {
  const { t } = useTranslation()
  const [isCopying, setIsCopying] = useState(false)
  // Nothing repeats by itself: after the last step the client waits for the coach.
  const needsPlan = !hasTrainings(client) || client.current === null

  return (
    <>
      <PlanHeader client={client} hasReview={hasReview} onShow={onShow} onCopy={() => setIsCopying(true)} onBack={() => goTo(HOME)} />
      <LostChanges client={client} />
      <PreparedNotice client={client} />
      {needsPlan && client.draft === null && client.next === null && (
        <NewPlan clientId={client.id} hasPlan={hasTrainings(client)} />
      )}
      <Plan
        client={client}
        first={recordingsOf === undefined ? undefined : { at: 'recordings', exerciseId: recordingsOf }}
        onFirstClosed={() => goTo(clientPath(client.id, 'plan'), { replace: true })}
      />
      {isCopying && (
        <ClientPicker
          title={t('plans.copy')}
          from={{ kind: 'client', clientId: client.id }}
          onClose={() => setIsCopying(false)}
        />
      )}
    </>
  )
}
