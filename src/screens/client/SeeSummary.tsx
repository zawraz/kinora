import { useMutation } from 'convex/react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { Moving } from '../../components/Moving'
import type { ClientPage } from '../../lib/progress'
import { useSaving } from '../../lib/useSaving'

export type Summary = NonNullable<ClientPage['summary']>

/** The client has looked at the summary and goes on to the next round. */
export function SeeSummary({ summary, className }: { summary: Summary; className?: string }) {
  const { t } = useTranslation()
  const see = useMutation(api.trainings.seeSummary)
  const { save, state } = useSaving(async () => void (await see({ id: summary.id })))
  const isLast = summary.number >= summary.all
  return (
    <Moving className="flex flex-1 flex-col gap-3">
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <Button look="action" className={className} disabled={state === 'saving'} onClick={() => void save()}>
        {isLast ? t('summary.done') : t(`summary.next.${summary.kind}`, { number: summary.number + 1 })}
      </Button>
    </Moving>
  )
}
