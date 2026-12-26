import { useTranslation } from 'react-i18next'
import { Page, PageHeader } from '../../components/Page'
import { enduranceStart } from '../../lib/path'
import type { PlanView } from '../../lib/plan'
import { EnduranceForm } from './EnduranceForm'
import { SectionForm } from './SectionForm'

/** What the coach opens about endurance in a plan: a new training or section, or one to change. */
export function EnduranceScreen({
  plan,
  who,
  home,
  opened: { trainingId },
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
  if (training && training.kind !== 'endurance') {
    return <SectionForm key={training.id} plan={plan} training={training} who={who} home={home} />
  }
  return <EnduranceForm key={trainingId} plan={plan} training={training} start={enduranceStart()} who={who} home={home} />
}
