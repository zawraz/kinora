import { useQuery } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Id } from '../../convex/_generated/dataModel'
import { api } from '../../convex/_generated/api'
import { Alert } from '../components/Alert'
import { Button } from '../components/Button'
import { Moving } from '../components/Moving'
import { Sheet } from '../components/Sheet'
import { currentLanguage } from '../i18n'
import { formatFullDay, today, weekStart } from '../lib/dates'
import { lengthOf } from '../lib/plan'
import { usePrepare } from '../lib/usePrepare'

/**
 * The ways to a client's next plan: their current one again, as a copy to adjust, or a new one. Each
 * opens a draft to confirm.
 */
export function NewPlan({ clientId, hasPlan }: { clientId: Id<'users'>; hasPlan: boolean }) {
  const { t } = useTranslation()
  const { prepare, state } = usePrepare()
  const [isChoosing, setIsChoosing] = useState(false)

  return (
    <Moving className="flex flex-col gap-3">
      {state === 'failed' && !isChoosing && <Alert>{t('client.failed')}</Alert>}
      <div className="flex flex-wrap gap-3 *:flex-auto md:*:flex-none">
        {hasPlan && (
          <Button
            look="action"
            disabled={state === 'saving'}
            onClick={() => void prepare({ clientId, from: { kind: 'client', clientId } })}
          >
            {t('plans.extend')}
          </Button>
        )}
        <Button look={hasPlan ? 'dark' : 'action'} onClick={() => setIsChoosing(true)}>
          {t(hasPlan ? 'plans.replace' : 'plans.give')}
        </Button>
      </div>
      {isChoosing && <SourceSheet clientId={clientId} onClose={() => setIsChoosing(false)} />}
    </Moving>
  )
}

/** What a new plan starts from. */
function SourceSheet({ clientId, onClose }: { clientId: Id<'users'>; onClose: () => void }) {
  const { t } = useTranslation()
  const templates = useQuery(api.programs.templates)
  const others = useQuery(api.coachings.board, { weekStart: weekStart(today()) })?.filter(
    ({ id, hasPlan }) => hasPlan && id !== clientId,
  )
  const earlier = useQuery(api.programs.earlier, { clientId })
  const { prepare, state } = usePrepare()
  const isSaving = state === 'saving'

  return (
    <Sheet title={t('plans.new')} onClose={onClose}>
      <p className="max-w-3xl text-lg md:text-xl">{t('plans.assignText')}</p>
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <Button
        look="quiet"
        className="self-start"
        disabled={isSaving}
        onClick={() => void prepare({ clientId, from: { kind: 'scratch' } })}
      >
        {t('plans.fromScratch')}
      </Button>
      <section className="flex flex-col gap-3">
        <h3 className="text-xl font-bold md:text-2xl">{t('plans.fromTemplate')}</h3>
        {templates?.length === 0 && <p className="text-lg">{t('plans.noTemplates')}</p>}
        <ul className="grid gap-3 md:grid-cols-2">
          {templates?.map(({ id, name, cycle, trainings }) => (
            <li key={id}>
              <SourceButton
                name={name ?? t('home.noName')}
                text={`${lengthOf(cycle, t)}. ${trainings.join(', ')}`}
                disabled={isSaving}
                onClick={() => void prepare({ clientId, from: { kind: 'plan', id } })}
              />
            </li>
          ))}
        </ul>
      </section>
      {earlier && earlier.length > 0 && (
        <section className="flex flex-col gap-3">
          <h3 className="text-xl font-bold md:text-2xl">{t('plans.fromEarlier')}</h3>
          <ul className="grid gap-3 md:grid-cols-2">
            {earlier.map(({ id, name, startedOn, cycle, trainings }) => (
              <li key={id}>
                <SourceButton
                  look="bg-quiet"
                  name={
                    name ??
                    (startedOn
                      ? t('plans.since', { day: formatFullDay(startedOn, currentLanguage()) })
                      : t('plans.first'))
                  }
                  text={`${lengthOf(cycle, t)}. ${trainings.join(', ')}`}
                  disabled={isSaving}
                  onClick={() => void prepare({ clientId, from: { kind: 'plan', id } })}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
      {others && others.length > 0 && (
        <section className="flex flex-col gap-3">
          <h3 className="text-xl font-bold md:text-2xl">{t('plans.fromClient')}</h3>
          <ul className="grid gap-3 md:grid-cols-2">
            {others.map(({ id, name, steps, isPeriodized }) => (
              <li key={id}>
                <SourceButton
                  look="bg-card-a"
                  name={name ?? t('home.noName')}
                  text={t(isPeriodized ? 'cycle.weeks' : 'cycle.rounds', { number: steps })}
                  disabled={isSaving}
                  onClick={() => void prepare({ clientId, from: { kind: 'client', clientId: id } })}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </Sheet>
  )
}

function SourceButton({
  look = 'bg-card-c',
  name,
  text,
  disabled,
  onClick,
}: {
  look?: string
  name: string
  text: string
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex size-full min-h-16 cursor-pointer flex-col gap-1 rounded-2xl px-5 py-4 text-left wrap-anywhere focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action disabled:opacity-60 ${look}`}
    >
      <strong className="text-lg md:text-xl">{name}</strong>
      {text}
    </button>
  )
}
