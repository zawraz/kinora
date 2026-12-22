import { useQuery } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { Button } from '../../components/Button'
import { Message } from '../../components/Message'
import { Title } from '../../components/Title'
import { currentLanguage } from '../../i18n'
import { formatWeek, today, weekStart } from '../../lib/dates'
import { goBack } from '../../lib/path'
import { hasTrainings } from '../../lib/plan'
import { useKept } from '../../lib/useKept'
import { NewPlan } from '../NewPlan'
import { ClientPicker } from '../PreparedPlan'
import { NewComments } from './Comments'
import { Plan } from './Plan'
import { PreparedNotice } from './PreparedNotice'

/** A client as their coach sees them: the week on the body map, and every training with its progress. */
export function Client({ id }: { id: string }) {
  const { t } = useTranslation()
  const week = weekStart(today())
  const [isCopying, setIsCopying] = useState(false)
  const [step, setStep] = useState<string>()
  const client = useKept(useQuery(api.trainings.ofClient, { clientId: id, weekStart: week, step }))

  if (client === undefined) return <Message>{t('backend.connecting')}</Message>
  if (client === null) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 p-6 text-lg md:max-w-xl md:text-2xl">
        <p>{t('client.notFound')}</p>
        <Button look="quiet" onClick={goBack}>
          {t('client.back')}
        </Button>
      </main>
    )
  }

  // Nothing repeats by itself: after the last step the client waits for the coach.
  const needsPlan = !hasTrainings(client) || client.current === null

  return (
    <main className="mx-auto flex w-full max-w-[100rem] flex-1 min-[150rem]:max-w-[132rem] flex-col gap-6 p-6 md:gap-8 md:px-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <Title>{client.name ?? t('home.noName')}</Title>
          <p className="pt-1 text-lg md:text-2xl">{t('client.week', { week: formatWeek(week, currentLanguage()) })}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          {hasTrainings(client) && (
            <Button look="quiet" onClick={() => setIsCopying(true)}>
              {t('plans.copy')}
            </Button>
          )}
          <Button look="quiet" onClick={goBack}>
            {t('client.back')}
          </Button>
        </div>
      </div>
      <PreparedNotice client={client} />
      {needsPlan && client.draft === null && client.next === null && (
        <NewPlan clientId={client.id} hasPlan={hasTrainings(client)} />
      )}
      <NewComments clientId={client.id} />
      <Plan client={client} week={week} onShow={setStep} />
      {isCopying && (
        <ClientPicker
          title={t('plans.copy')}
          from={{ kind: 'client', clientId: client.id }}
          onClose={() => setIsCopying(false)}
        />
      )}
    </main>
  )
}
