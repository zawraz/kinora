import { useQuery } from 'convex/react'
import { CircleAlert, ClipboardList, MessageCircle } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { Badge } from '../../components/Badge'
import { Blocks } from '../../components/Block'
import { Button } from '../../components/Button'
import { Connecting } from '../../components/Connecting'
import { Page } from '../../components/Page'
import { WayIn, WaysIn } from '../../components/WayIn'
import { currentLanguage } from '../../i18n'
import { formatWeek, weekStart } from '../../lib/dates'
import { clientPath, enduranceStart, goTo, HOME, openedEndurance, openedRecordings, usePath, type ClientPart } from '../../lib/path'
import { hasTrainings, planOfClient } from '../../lib/plan'
import { usePlanReminder } from '../../lib/planReminder'
import type { ClientPage } from '../../lib/progress'
import { remarkCount } from '../../lib/remarks'
import { useKept } from '../../lib/useKept'
import { useToday } from '../../lib/useToday'
import { EnduranceScreen } from '../endurance/EnduranceScreen'
import { NewPlan } from '../NewPlan'
import { ClientPicker } from '../PreparedPlan'
import { BodyWayIn } from './BodyWayIn'
import { LostChanges, UnsavedBar, UnsavedSheet } from './UnsavedPlan'
import { ClientHeader } from './ClientHeader'
import { ClientNotFound } from './ClientNotFound'
import { ClientComments } from './Comments'
import { ClientGoalsNow } from './Goals'
import { Plan } from './Plan'
import { PreparedNotice } from './PreparedNotice'
import { ClientLastVisit } from './Visits'
import { TestsWayIn } from './TestsWayIn'
import { WeightWayIn } from './WeightWayIn'

/** A client as their coach sees them, one part of the navigation at a time. */
export function Client({ id, part }: { id: string; part: ClientPart | 'endurance' }) {
  const { t } = useTranslation()
  const week = weekStart(useToday())
  // The week a recording is in, when a client's card led here.
  const path = usePath()
  const opened = openedRecordings(path)
  const endurance = openedEndurance(path)
  const [step, setStep] = useState(() => (endurance ? enduranceStart().step : opened?.step))
  const client = useKept(useQuery(api.trainings.ofClient, { clientId: id, weekStart: week, step }))

  const reminder = usePlanReminder(endurance ? 'endurance' : part, client ? client.unsaved !== null : undefined)

  if (client === undefined) return <Connecting />
  if (client === null) return <ClientNotFound onBack={() => goTo(HOME)} />

  if (endurance) {
    const who = client.name ?? t('home.noName')
    return <EnduranceScreen plan={planOfClient(client)} who={who} home={clientPath(id, 'plan')} opened={endurance} />
  }
  return (
    <Page
      // On a phone the plan is as tall as the room for it, so that only the training scrolls.
      className={
        part === 'plan'
          ? `${client.unsaved ? 'max-lg:h-auto max-lg:min-h-210' : 'max-lg:h-[calc(100dvh-var(--spacing-header)-var(--footer))]'} max-lg:[interpolate-size:allow-keywords] motion-safe:max-lg:transition-[height] motion-safe:max-lg:duration-(--time-close) motion-safe:max-lg:ease-glide max-lg:flex-none max-lg:gap-3 max-lg:overflow-y-auto max-lg:py-3 max-md:pt-6`
          : ''
      }
    >
      <ClientHeader
        name={client.name}
        text={t('client.week', { week: formatWeek(week, currentLanguage()) })}
        onBack={() => goTo(HOME)}
      />
      {part === 'about' && (
        <>
          <About clientId={client.id} week={week} />
          <Blocks>
            <ClientGoalsNow clientId={client.id} />
            <ClientLastVisit clientId={client.id} />
          </Blocks>
        </>
      )}
      {part === 'plan' && (
        <>
          <CurrentPlan client={client} onShow={setStep} recordingsOf={opened?.exerciseId} />
          <UnsavedBar client={client} onShow={reminder.open} />
          {/* One sheet at a time: a client's recordings, opened from elsewhere, come first. */}
          {reminder.isOpen && !opened && client.unsaved && (
            <UnsavedSheet client={client} unsaved={client.unsaved} onClose={reminder.close} />
          )}
        </>
      )}
      {part === 'comments' && <ClientComments clientId={client.id} />}
    </Page>
  )
}

/** The ways in to what the client tells their coach besides the trainings, to their weight and to their body map. */
function About({ clientId, week }: { clientId: string; week: string }) {
  const { t } = useTranslation()
  const worse = useQuery(api.reports.newest, { clientId, weekStart: week })?.worse.length ?? 0
  const remarks = useQuery(api.comments.currentCount, { clientId }) ?? { new: 0, current: 0 }
  const remarksBadge =
    remarks.new > 0 ? (
      <Badge
        icon={MessageCircle}
        count={remarkCount(remarks.new)}
        label={t('remarks.newCount', { number: remarkCount(remarks.new) })}
        isDark
      />
    ) : (
      remarks.current > 0 && (
        <Badge
          icon={MessageCircle}
          count={remarkCount(remarks.current)}
          label={t('remarks.currentCount', { number: remarkCount(remarks.current) })}
        />
      )
    )

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-2xl font-bold md:text-3xl">{t('client.parts.about')}</h2>
      <WaysIn>
        <WayIn
          icon={ClipboardList}
          title={t('report.title')}
          badge={worse > 0 && <Badge icon={CircleAlert} count={worse} label={t('report.worseCount', { number: worse })} isDark />}
          isUrgent={worse > 0}
          onOpen={() => goTo(clientPath(clientId, 'report'))}
        />
        <WayIn
          icon={MessageCircle}
          title={t('remarks.title')}
          badge={remarksBadge}
          isUrgent={remarks.new > 0}
          onOpen={() => goTo(clientPath(clientId, 'remarks'))}
        />
        <WeightWayIn clientId={clientId} path={clientPath(clientId, 'measurements')} />
        <BodyWayIn clientId={clientId} path={clientPath(clientId, 'body')} />
        <TestsWayIn clientId={clientId} path={clientPath(clientId, 'tests')} />
      </WaysIn>
    </section>
  )
}

/** What the client trains now, and what is prepared for them or still has to be. */
function CurrentPlan({
  client,
  onShow,
  recordingsOf,
}: {
  client: ClientPage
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
      <LostChanges client={client} />
      <PreparedNotice client={client} />
      {needsPlan && client.draft === null && client.next === null && (
        <NewPlan clientId={client.id} hasPlan={hasTrainings(client)} />
      )}
      <Plan
        client={client}
        onShow={onShow}
        first={recordingsOf === undefined ? undefined : { at: 'recordings', exerciseId: recordingsOf }}
        onFirstClosed={() => goTo(clientPath(client.id, 'plan'), { replace: true })}
        heading={{
          title: t('client.parts.plan'),
          action: hasTrainings(client) && (
            <Button
              look="quiet"
              className="flex-none max-md:min-h-11 max-md:px-3 max-md:text-base md:min-h-12! md:text-lg!"
              onClick={() => setIsCopying(true)}
            >
              {t('plans.copy')}
            </Button>
          ),
        }}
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
