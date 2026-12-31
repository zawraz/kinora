import { useMutation, useQuery } from 'convex/react'
import type { FunctionArgs } from 'convex/server'
import { Check, Pencil, Play, Send } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { Back } from '../components/Back'
import { Alert } from '../components/Alert'
import { Button } from '../components/Button'
import { PLAN_HEADER } from '../components/classes'
import { Connecting } from '../components/Connecting'
import { Sheet } from '../components/Sheet'
import { Page } from '../components/Page'
import { today } from '../lib/dates'
import { clientPath, enduranceStart, goBack, goTo, keptDraft, openedEndurance, planPath, PLANS, usePath } from '../lib/path'
import { hasTrainings, planPrepared, type KeptEndurance, type PreparedPlan as Prepared } from '../lib/plan'
import { hasWork } from '../lib/progress'
import { useIsPhone } from '../lib/useIsPhone'
import { useKept } from '../lib/useKept'
import { usePrepare } from '../lib/usePrepare'
import { useSaving } from '../lib/useSaving'
import { useWhileHere } from '../lib/useWhileHere'
import { CycleSheet } from './client/CycleSheet'
import { Action, Step } from './client/PlanHeader'
import { TrainingList } from './client/TrainingList'
import { EnduranceScreen } from './endurance/EnduranceScreen'

/**
 * A plan no client follows yet: a template, or one for a client, who gets it only once the coach
 * confirms it here. Every way to a new plan ends on this screen.
 */
export function PreparedPlan({ id }: { id: string }) {
  const { t } = useTranslation()
  const endurance = openedEndurance(usePath())
  const [step, setStep] = useState(() => (endurance ? enduranceStart().step : keptDraft<KeptEndurance>()?.step))
  const plan = useKept(useQuery(api.programs.prepared, { id, step }))
  const [isLeaving, setIsLeaving] = useState(false)
  // Here, as the plan is gone before the answer comes. Whoever left meanwhile stays where they went.
  const leaveTo = useWhileHere((path: string) => goTo(path, { replace: true }))

  // Once it is confirmed or deleted there is no such plan any more, a moment before this screen goes.
  if (plan === undefined || (plan === null && isLeaving)) return <Connecting />
  if (plan === null) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 p-6 text-lg md:max-w-xl md:text-2xl">
        <p>{t('plans.notFound')}</p>
        <Back onBack={goBack} />
      </main>
    )
  }
  if (endurance) {
    const who = plan.client ? (plan.client.name ?? t('home.noName')) : (plan.name ?? t('home.noName'))
    return <EnduranceScreen plan={planPrepared(plan)} who={who} home={planPath(id)} opened={endurance} />
  }
  return <Preparing plan={plan} onShow={setStep} onLeave={setIsLeaving} onGone={leaveTo} />
}

/** The main thing to do with it: give a template to a client, confirm a draft, start the next plan early. */
const MAIN_ICONS = { template: Send, draft: Check, next: Play }

function Preparing({
  plan,
  onShow,
  onLeave,
  onGone,
}: {
  plan: Prepared
  onShow: (step: string) => void
  onLeave: (isLeaving: boolean) => void
  /** Once it is confirmed or deleted, with where to go then. */
  onGone: (path: string) => void
}) {
  const { t } = useTranslation()
  const { id, state, client } = plan
  const isPhone = useIsPhone()
  const [open, setOpen] = useState<'main' | 'edit' | null>(null)
  const rename = useMutation(api.programs.rename)
  const remove = useMutation(api.programs.remove)
  const name = plan.name ?? t('home.noName')
  const clientName = client?.name ?? t('home.noName')

  const view = planPrepared(plan)
  const status = state !== 'template' && t(`plans.status.${state}`)

  return (
    // On a phone the plan is as tall as the room for it, so that only the training scrolls.
    <Page className="max-lg:h-[calc(100dvh-var(--spacing-header)-var(--footer))] max-lg:flex-none max-lg:gap-3 max-lg:overflow-y-auto max-lg:py-3">
      <div className={PLAN_HEADER}>
        <div className="flex min-w-0 flex-1 items-center gap-3 md:flex-initial md:items-start md:gap-6">
          <div className="min-w-0 flex-1 md:flex-initial">
            <h1 className="text-lg leading-tight font-extrabold tracking-tight wrap-anywhere md:text-4xl">
              {client ? t('plans.forClient', { name: clientName }) : name}
            </h1>
            <Step plan={view} onShow={onShow} />
            {status && <p className="md:text-lg">{status}</p>}
          </div>
          <div className="flex flex-none gap-2">
            <Action isMain={hasTrainings(plan)} icon={MAIN_ICONS[state]} label={t(`plans.main.${state}`)} onClick={() => setOpen('main')} />
            <Action icon={Pencil} label={t('client.editPlan')} onClick={() => setOpen('edit')} />
          </div>
        </div>
        <Back className="flex-none" onBack={goBack} />
      </div>
      <TrainingList plan={view} deck={isPhone ? { summary: null } : undefined} />
      {open === 'edit' && (
        <CycleSheet
          plan={view}
          naming={client ? undefined : { name: plan.name ?? '', onRename: (name) => rename({ id, name }) }}
          remove={{
            label: t(`plans.remove.${state}`),
            warning: t(`plans.removeWarning.${state}`),
            onRemove: async () => {
              onLeave(true)
              try {
                await remove({ id })
              } catch (error) {
                onLeave(false)
                throw error
              }
              onGone(client ? clientPath(client.id, 'plan') : PLANS)
            },
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {open === 'main' &&
        (client ? (
          <ConfirmSheet plan={plan} client={client} onLeave={onLeave} onGone={onGone} onClose={() => setOpen(null)} />
        ) : (
          <ClientPicker title={t('plans.assign')} from={{ kind: 'plan', id }} onClose={() => setOpen(null)} />
        ))}
    </Page>
  )
}

/** Gives the plan to its client. While they still follow another one, the coach chooses when. */
function ConfirmSheet({
  plan,
  client,
  onLeave,
  onGone,
  onClose,
}: {
  plan: Prepared
  client: NonNullable<Prepared['client']>
  onLeave: (isLeaving: boolean) => void
  onGone: (path: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { id, state, isClientBusy, cycle, steps, trainings } = plan
  const confirm = useMutation(api.programs.confirm)
  const { save, state: saving } = useSaving(async (start: 'now' | 'after') => {
    onLeave(true)
    try {
      await confirm({ id, start, today: today() })
    } catch (error) {
      onLeave(false)
      throw error
    }
    onGone(clientPath(client.id, 'plan'))
  })
  // Only one week of a periodized plan is here, and it may be an empty one.
  const isPeriodized = cycle.kind === 'periodized'
  const isEmpty = isPeriodized ? !hasTrainings(plan) : !trainings.some(hasWork)
  const emptyWeeks = isPeriodized ? steps.flatMap((step, index) => (step.trainings > 0 ? [] : index + 1)) : []
  const isDisabled = isEmpty || saving === 'saving'
  const canWait = isClientBusy && state === 'draft'

  return (
    <Sheet title={t(`plans.main.${state}`)} onClose={onClose}>
      <p className="max-w-3xl text-lg md:text-xl">
        {isEmpty ? t('plans.emptyPlan') : t(canWait ? 'plans.whenToStart' : 'plans.startsAtOnce', { name: client.name ?? t('home.noName') })}
      </p>
      {!isEmpty && emptyWeeks.length > 0 && <p className="text-lg">{t('cycle.emptyWeeks', { weeks: emptyWeeks.join(', ') })}</p>}
      {saving === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <div className="flex flex-col gap-3 md:flex-row">
        {canWait && (
          <Button look="action" disabled={isDisabled} onClick={() => void save('after')}>
            {t('plans.startAfter')}
          </Button>
        )}
        <Button look={canWait ? 'quiet' : 'action'} disabled={isDisabled} onClick={() => void save('now')}>
          {t(isClientBusy ? 'plans.startNow' : 'plans.confirm')}
        </Button>
      </div>
    </Sheet>
  )
}

/** What a client's new plan is a copy of. */
type Source = FunctionArgs<typeof api.programs.prepare>['from']

/** Asks which client a plan is for, then opens their copy. */
export function ClientPicker({ title, from, onClose }: { title: string; from: Source; onClose: () => void }) {
  const { t } = useTranslation()
  const clients = useQuery(api.coachings.clients)?.filter(({ id }) => from.kind !== 'client' || id !== from.clientId)
  const { prepare, state, hasDraft } = usePrepare()

  return (
    <Sheet title={title} onClose={onClose}>
      <p className="max-w-3xl text-lg md:text-xl">{t('plans.assignText')}</p>
      {hasDraft ? <Alert>{t('plans.draftExists')}</Alert> : state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      {clients?.length === 0 && <p className="slab bg-card-a p-6 text-lg">{t(from.kind === 'client' ? 'plans.noOtherClients' : 'home.noClients')}</p>}
      <ul className="grid gap-3 md:grid-cols-2">
        {clients?.map(({ id, name }) => (
          <li key={id}>
            <button
              type="button"
              disabled={state === 'saving'}
              onClick={() => void prepare({ clientId: id, from })}
              className="min-h-16 w-full cursor-pointer rounded-2xl bg-card-a px-5 py-3 text-left text-lg font-bold wrap-anywhere focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action disabled:opacity-60 md:text-xl"
            >
              {name ?? t('home.noName')}
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}
