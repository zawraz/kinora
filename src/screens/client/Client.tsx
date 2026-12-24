import { useQuery } from 'convex/react'
import { CircleAlert, ClipboardList, MessageCircle } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { Badge } from '../../components/Badge'
import { Button } from '../../components/Button'
import { Message } from '../../components/Message'
import { WayIn, WaysIn } from '../../components/WayIn'
import { currentLanguage } from '../../i18n'
import { formatWeek, today, weekStart } from '../../lib/dates'
import { clientPath, goTo, HOME, openPart, type ClientPart } from '../../lib/path'
import { hasTrainings } from '../../lib/plan'
import type { ClientPage } from '../../lib/progress'
import { remarkCount } from '../../lib/remarks'
import { useKept } from '../../lib/useKept'
import { NewPlan } from '../NewPlan'
import { ClientPicker } from '../PreparedPlan'
import { ClientHeader } from './ClientHeader'
import { ClientNotFound } from './ClientNotFound'
import { ClientComments } from './Comments'
import { Plan } from './Plan'
import { PreparedNotice } from './PreparedNotice'

/** A client as their coach sees them, one part of the navigation at a time. */
export function Client({ id, part }: { id: string; part: ClientPart }) {
  const { t } = useTranslation()
  const week = weekStart(today())
  const [step, setStep] = useState<string>()
  const client = useKept(useQuery(api.trainings.ofClient, { clientId: id, weekStart: week, step }))

  if (client === undefined) return <Message>{t('backend.connecting')}</Message>
  if (client === null) return <ClientNotFound onBack={() => goTo(HOME)} />

  return (
    <main
      className={`mx-auto flex w-full max-w-[100rem] flex-1 flex-col gap-6 p-6 md:gap-8 md:px-12 min-[150rem]:max-w-[132rem] ${
        // On a phone the plan is as tall as the room for it, so that only the training scrolls.
        part === 'plan'
          ? 'max-lg:h-[calc(100dvh-var(--spacing-header)-var(--footer))] max-lg:flex-none max-lg:gap-3 max-lg:overflow-y-auto max-lg:py-3'
          : ''
      }`}
    >
      <ClientHeader
        name={client.name}
        text={t('client.week', { week: formatWeek(week, currentLanguage()) })}
        onBack={() => goTo(HOME)}
      />
      {part === 'about' && <About clientId={client.id} week={week} />}
      {part === 'plan' && <CurrentPlan client={client} onShow={setStep} />}
      {part === 'comments' && <ClientComments clientId={client.id} />}
    </main>
  )
}

/** The ways in to what the client tells their coach besides the trainings. */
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
          onOpen={() => openPart(clientPath(clientId, 'report'))}
        />
        <WayIn
          icon={MessageCircle}
          title={t('remarks.title')}
          badge={remarksBadge}
          isUrgent={remarks.new > 0}
          onOpen={() => openPart(clientPath(clientId, 'remarks'))}
        />
      </WaysIn>
    </section>
  )
}

/** What the client trains now, and what is prepared for them or still has to be. */
function CurrentPlan({ client, onShow }: { client: ClientPage; onShow: (step: string) => void }) {
  const { t } = useTranslation()
  const [isCopying, setIsCopying] = useState(false)
  // Nothing repeats by itself: after the last step the client waits for the coach.
  const needsPlan = !hasTrainings(client) || client.current === null

  return (
    <>
      <PreparedNotice client={client} />
      {needsPlan && client.draft === null && client.next === null && (
        <NewPlan clientId={client.id} hasPlan={hasTrainings(client)} />
      )}
      <Plan
        client={client}
        onShow={onShow}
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
