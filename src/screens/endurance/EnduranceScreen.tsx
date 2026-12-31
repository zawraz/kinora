import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Page, PageHeader } from '../../components/Page'
import { enduranceStart, goTo } from '../../lib/path'
import type { PlanView } from '../../lib/plan'
import { EnduranceForm } from './EnduranceForm'
import { ResultScreen } from './ResultScreen'

/** Leads to another address, from one that nothing is at any more. */
function Leave({ to }: { to: string }) {
  useEffect(() => goTo(to, { replace: true }), [to])
  return null
}

/** What the coach opens about endurance in a plan: a new training of it, one to change, or how it went. */
export function EnduranceScreen({
  plan,
  who,
  home,
  opened: { trainingId, isDone },
}: {
  plan: PlanView
  /** Whose plan it is, or what a template is called. */
  who: string
  /** The plan's own address. */
  home: string
  opened: { trainingId: string | null; isDone: boolean }
}) {
  const { t } = useTranslation()
  const training = plan.trainings.find(({ id }) => id === trainingId)

  if (trainingId !== null && !training) {
    return (
      <Page>
        <PageHeader title={t('endurance.title')} text={who} backTo={home} />
        <p className="slab bg-card-a p-6 text-lg">{t('endurance.notFound')}</p>
      </Page>
    )
  }
  if (training && isDone) {
    return <ResultScreen training={training} step={plan.shown} paces={plan.paces} tests={plan.tests} viewer="coach" text={who} home={home} />
  }
  // In a strength training it is changed in a sheet over the plan.
  if (training && training.kind !== 'endurance') {
    return <Leave to={home} />
  }
  return <EnduranceForm key={trainingId} plan={plan} training={training} start={enduranceStart()} who={who} home={home} />
}
