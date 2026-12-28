import { useMutation, useQuery } from 'convex/react'
import type { FunctionArgs } from 'convex/server'
import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { ActionBar } from '../components/ActionBar'
import { Alert } from '../components/Alert'
import { Button } from '../components/Button'
import { Message } from '../components/Message'
import { Remove } from '../components/Remove'
import { Sheet } from '../components/Sheet'
import { Page } from '../components/Page'
import { Title } from '../components/Title'
import { today } from '../lib/dates'
import { clientPath, enduranceStart, goBack, goTo, openedEndurance, planPath, PLANS, usePath } from '../lib/path'
import { hasTrainings, planPrepared, type PreparedPlan as Prepared } from '../lib/plan'
import { hasWork } from '../lib/progress'
import { useKept } from '../lib/useKept'
import { usePrepare } from '../lib/usePrepare'
import { useSaving } from '../lib/useSaving'
import { useWhileHere } from '../lib/useWhileHere'
import { TrainingList } from './client/TrainingList'
import { EnduranceScreen } from './endurance/EnduranceScreen'
import { NameSheet } from './NameSheet'
import { BAR_BUTTON } from '../components/classes'

/**
 * A plan no client follows yet: a template, or one for a client, who gets it only once the coach
 * confirms it here. Every way to a new plan ends on this screen.
 */
export function PreparedPlan({ id }: { id: string }) {
  const { t } = useTranslation()
  const endurance = openedEndurance(usePath())
  const [step, setStep] = useState(() => (endurance ? enduranceStart().step : undefined))
  const plan = useKept(useQuery(api.programs.prepared, { id, step }))
  const [isLeaving, setIsLeaving] = useState(false)
  // Here, as the plan is gone before the answer comes. Whoever left meanwhile stays where they went.
  const leaveTo = useWhileHere((path: string) => goTo(path, { replace: true }))

  // Once it is confirmed or deleted there is no such plan any more, a moment before this screen goes.
  if (plan === undefined || (plan === null && isLeaving)) return <Message>{t('backend.connecting')}</Message>
  if (plan === null) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 p-6 text-lg md:max-w-xl md:text-2xl">
        <p>{t('plans.notFound')}</p>
        <Button look="quiet" onClick={goBack}>
          {t('client.back')}
        </Button>
      </main>
    )
  }
  if (endurance) {
    const who = plan.client ? (plan.client.name ?? t('home.noName')) : (plan.name ?? t('home.noName'))
    return <EnduranceScreen plan={planPrepared(plan)} who={who} home={planPath(id)} opened={endurance} />
  }
  return <Preparing plan={plan} onShow={setStep} onLeave={setIsLeaving} onGone={leaveTo} />
}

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
  const [isNaming, setIsNaming] = useState(false)
  const rename = useMutation(api.programs.rename)
  const remove = useMutation(api.programs.remove)
  const name = plan.name ?? t('home.noName')
  const clientName = client?.name ?? t('home.noName')

  return (
    <Page>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-start gap-3">
            <Title>{client ? t('plans.forClient', { name: clientName }) : name}</Title>
            {!client && (
              <button
                type="button"
                aria-label={t('plans.rename')}
                onClick={() => setIsNaming(true)}
                className="flex size-12 flex-none cursor-pointer items-center justify-center rounded-2xl bg-quiet focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action"
              >
                <Pencil aria-hidden className="size-5" />
              </button>
            )}
          </div>
          <p className="max-w-3xl pt-1 text-lg md:text-xl">{t(`plans.about.${state}`)}</p>
        </div>
        <Button look="quiet" onClick={goBack}>
          {t('client.back')}
        </Button>
      </div>
      <TrainingList
        plan={planPrepared(plan)}
        onShow={onShow}
        bar={(addTraining) => (
          <ActionBar label={t('plans.actions')}>
            {client ? <Confirm plan={plan} clientId={client.id} onLeave={onLeave} onGone={onGone} /> : <Assign plan={plan} />}
            {addTraining}
            <Remove
              inBar
              label={t(`plans.remove.${state}`)}
              warning={t(`plans.removeWarning.${state}`)}
              onRemove={async () => {
                onLeave(true)
                try {
                  await remove({ id })
                } catch (error) {
                  onLeave(false)
                  throw error
                }
                onGone(client ? clientPath(client.id, 'plan') : PLANS)
              }}
            />
          </ActionBar>
        )}
      />
      {isNaming && (
        <NameSheet
          title={t('plans.rename')}
          label={t('plans.name')}
          initial={plan.name ?? ''}
          onSave={(name) => rename({ id, name })}
          onClose={() => setIsNaming(false)}
        />
      )}
    </Page>
  )
}

/** Gives the plan to its client. While they still follow another one, the coach chooses when. */
function Confirm({
  plan,
  clientId,
  onLeave,
  onGone,
}: {
  plan: Prepared
  clientId: string
  onLeave: (isLeaving: boolean) => void
  onGone: (path: string) => void
}) {
  const { t } = useTranslation()
  const { id, state, isClientBusy, cycle, trainings } = plan
  const confirm = useMutation(api.programs.confirm)
  const { save, state: saving } = useSaving(async (start: 'now' | 'after') => {
    onLeave(true)
    try {
      await confirm({ id, start, today: today() })
    } catch (error) {
      onLeave(false)
      throw error
    }
    onGone(clientPath(clientId, 'plan'))
  })
  // Only one week of a periodized plan is here, and it may be an empty one.
  const isEmpty =
    cycle.kind === 'periodized' ? !hasTrainings(plan) : !trainings.some(hasWork)
  const isDisabled = isEmpty || saving === 'saving'

  // In the bar: the hint and a failure take its whole width, the buttons share a row on a phone.
  const button = `${isClientBusy && state === 'draft' ? 'flex-[1_1_40%]' : 'flex-[1_1_100%]'} md:flex-none ${BAR_BUTTON}`
  return (
    <>
      {saving === 'failed' && (
        <div className="basis-full">
          <Alert>{t('client.failed')}</Alert>
        </div>
      )}
      {isEmpty && <p className="basis-full md:text-lg">{t('plans.emptyPlan')}</p>}
      {isClientBusy ? (
        <>
          {state === 'draft' && (
            <Button look="action" className={button} disabled={isDisabled} onClick={() => void save('after')}>
              {t('plans.startAfter')}
            </Button>
          )}
          <Button look={state === 'draft' ? 'dark' : 'action'} className={button} disabled={isDisabled} onClick={() => void save('now')}>
            {t('plans.startNow')}
          </Button>
        </>
      ) : (
        <Button look="action" className={button} disabled={isDisabled} onClick={() => void save('now')}>
          {t('plans.confirm')}
        </Button>
      )}
    </>
  )
}

/** Makes a copy of the template for one of the coach's clients, to adjust and confirm. */
function Assign({ plan }: { plan: Prepared }) {
  const { t } = useTranslation()
  const [isChoosing, setIsChoosing] = useState(false)
  return (
    <>
      <Button look="action" className={`flex-[1_1_100%] md:flex-none ${BAR_BUTTON}`} onClick={() => setIsChoosing(true)}>
        {t('plans.assign')}
      </Button>
      {isChoosing && <ClientPicker title={t('plans.assign')} from={{ kind: 'plan', id: plan.id }} onClose={() => setIsChoosing(false)} />}
    </>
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
