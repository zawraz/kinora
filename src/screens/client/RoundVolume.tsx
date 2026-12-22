import { useMutation } from 'convex/react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Cycle } from '../../../convex/model/cycles'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { currentLanguage, type Language } from '../../i18n'
import type { ClientPage } from '../../lib/progress'
import { useSaving } from '../../lib/useSaving'

export type Summary = NonNullable<ClientPage['summary']>

const kilograms = (value: number, language: Language) =>
  new Intl.NumberFormat(language, { maximumFractionDigits: 0 }).format(value)

/** How much more or less, such as "+6,4%"; null when there is nothing to compare with. */
function changeOf({ volume, previous }: Summary, language: Language) {
  if (volume === null || previous === null || previous <= 0) return null
  const ratio = volume / previous - 1
  const text = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' })
    .format(ratio)
    .replace('-', '−')
  return { text, ratio }
}

/**
 * The volume of the round the client has just finished against the round before: kg × reps, added up
 * set by set. While a round lasts there is no number, only what is left of it.
 */
export function RoundVolume({
  summary,
  kind,
  left,
}: {
  summary: Summary | null
  kind: Cycle['kind']
  /** The trainings of the round still to complete or skip. */
  left: string[]
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  if (!summary && left.length === 0) return null

  const box = 'flex flex-col border-2 border-ink bg-white px-3 py-2.5'
  if (!summary) {
    const trainings = new Intl.ListFormat(language, { type: 'conjunction' }).format(left)
    return (
      <div className={box}>
        <p className="text-sm">{t(`summary.volume.${kind}`)}</p>
        <p className="text-lg font-bold">{t(`summary.pending.${kind}`)}</p>
        <p className="text-sm">{t('summary.left', { trainings })}</p>
      </div>
    )
  }

  const change = changeOf(summary, language)
  const Arrow = change && change.ratio !== 0 ? (change.ratio > 0 ? ArrowUp : ArrowDown) : null
  const kg = summary.volume === null ? '' : kilograms(summary.volume, language)
  return (
    <div className={box}>
      <p className="text-sm">{t(`summary.volume.${summary.kind}`)}</p>
      {change ? (
        <>
          <p className="flex items-center gap-2 font-display text-3xl">
            {Arrow && <Arrow aria-hidden strokeWidth={3.5} className="size-7 flex-none" />}
            <span className="sr-only">
              {t(change.ratio < 0 ? 'summary.down' : 'summary.up', { change: change.text.replace(/^[+−]/, '') })}
            </span>
            <span aria-hidden>{change.text}</span>
          </p>
          <p className="text-sm">
            {t(`summary.was.${summary.kind}`, { kg, previous: kilograms(summary.previous!, language) })}
          </p>
        </>
      ) : (
        <p className="font-semibold">
          {summary.volume === null ? t('summary.noWeight') : t(`summary.first.${summary.kind}`, { kg })}
        </p>
      )}
    </div>
  )
}

/** The client has looked at the summary and goes on to the next round. */
export function SeeSummary({ summary, className = '' }: { summary: Summary; className?: string }) {
  const { t } = useTranslation()
  const see = useMutation(api.trainings.seeSummary)
  const { save, state } = useSaving(async () => void (await see({ id: summary.id })))
  const isLast = summary.number >= summary.all
  return (
    <>
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <Button look="action" className={className} disabled={state === 'saving'} onClick={() => void save()}>
        {isLast ? t('summary.done') : t(`summary.next.${summary.kind}`, { number: summary.number + 1 })}
      </Button>
    </>
  )
}
