import { useMutation } from 'convex/react'
import { ConvexError } from 'convex/values'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { ActionBar } from '../../components/ActionBar'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { BAR_BUTTON } from '../../components/classes'
import { Sheet } from '../../components/Sheet'
import { currentLanguage } from '../../i18n'
import { formatRecentMoment } from '../../lib/dates'
import { useMoves } from '../../lib/moves'
import type { ClientPage } from '../../lib/progress'
import { useSaving } from '../../lib/useSaving'
import { ChangeList } from '../ChangeList'

type Unsaved = NonNullable<ClientPage['unsaved']>

/** As long as `--time-fade` in index.css. */
const FADE_MS = 140

/** The client's first name, for a sentence about them. */
function useShortName({ name }: Pick<ClientPage, 'name'>) {
  const { t } = useTranslation()
  return name?.trim().split(/\s+/)[0] || t('unsaved.theClient')
}

function useSavePlan({ id }: Pick<ClientPage, 'id'>, onSaved?: () => void) {
  const { t } = useTranslation()
  const save = useMutation(api.savedPlans.save)
  return useSaving(
    async () => {
      await save({ clientId: id })
      onSaved?.()
    },
    // The client has finished what the new cycle leaves out.
    (error) =>
      error instanceof ConvexError && (error.data as { code?: string }).code === 'STEP_BEGUN' ? t('unsaved.stepBegun') : null,
  )
}

/**
 * The bar at the bottom of a client's plan while it has unsaved changes: how many there are, with their
 * list behind `onShow`, and the buttons that give them to the client or drop them, which asks first.
 */
export function UnsavedBar({ client, onShow }: { client: ClientPage; onShow: () => void }) {
  const { unsaved } = client
  // What it said stays while it fades out.
  const [last, setLast] = useState(unsaved)
  if (unsaved && unsaved !== last) setLast(unsaved)
  useEffect(() => {
    if (unsaved) return
    const timer = setTimeout(() => setLast(null), FADE_MS)
    return () => clearTimeout(timer)
  }, [unsaved])
  const { t } = useTranslation()
  if (!last) return null
  return (
    <ActionBar label={t('unsaved.title')} isGone={!unsaved}>
      <BarContent client={client} unsaved={last} onShow={onShow} />
    </ActionBar>
  )
}

function BarContent({ client, unsaved: { changes }, onShow }: { client: ClientPage; unsaved: Unsaved; onShow: () => void }) {
  const { t } = useTranslation()
  const name = useShortName(client)
  const [isAsking, setIsAsking] = useState(false)
  const move = useMoves()
  const ask = (isAsking: boolean) => {
    move()
    setIsAsking(isAsking)
  }
  const discard = useMutation(api.savedPlans.discard)
  const saving = useSavePlan(client)
  const discarding = useSaving(() => discard({ clientId: client.id }))
  const isBusy = saving.state === 'saving' || discarding.state === 'saving'
  const count = changes.length

  if (isAsking) {
    const button = `flex-1 md:flex-none ${BAR_BUTTON}`
    return (
      <div data-moves className="flex basis-full flex-col gap-2 md:gap-3">
        <Alert>{discarding.state === 'failed' ? t('client.failed') : t('unsaved.discardWarning', { count, name })}</Alert>
        <div className="flex flex-wrap gap-2 md:gap-3">
          <Button className={button} disabled={isBusy} onClick={() => void discarding.save()}>
            {t('unsaved.discardAll')}
          </Button>
          <Button look="quiet" className={button} onClick={() => ask(false)}>
            {t('unsaved.keep')}
          </Button>
        </div>
      </div>
    )
  }
  return (
    <>
      {(saving.problem || saving.state === 'failed') && (
        <div className="basis-full">
          <Alert>{saving.problem ?? t('client.failed')}</Alert>
        </div>
      )}
      <p data-moves className="flex flex-wrap items-center gap-x-3 max-md:basis-full md:pr-3 md:text-lg">
        <strong className="font-bold">{t('unsaved.count', { count })}</strong>
        <button
          type="button"
          onClick={onShow}
          className="min-h-11 cursor-pointer font-semibold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action"
        >
          {t('unsaved.show')}
        </button>
      </p>
      <Button data-moves look="action" className={`flex-[2_0_auto] md:flex-none ${BAR_BUTTON}`} disabled={isBusy} onClick={() => void saving.save()}>
        {t('unsaved.save')}
      </Button>
      <Button data-moves look="quiet" className={`flex-1 md:flex-none ${BAR_BUTTON}`} disabled={isBusy} onClick={() => ask(true)}>
        {t('unsaved.discard')}
      </Button>
    </>
  )
}

/** Says that the plan isn't saved, with everything that waits in it. */
export function UnsavedSheet({ client, unsaved: { at, changes }, onClose }: { client: ClientPage; unsaved: Unsaved; onClose: () => void }) {
  const { t } = useTranslation()
  const name = useShortName(client)
  const { save, state, problem } = useSavePlan(client, onClose)
  return (
    <Sheet title={t('unsaved.notYet')} onClose={onClose}>
      <p className="max-w-3xl text-lg md:text-xl">
        {t('unsaved.since', { when: formatRecentMoment(at, currentLanguage(), t), name })}
      </p>
      <section className="flex flex-col gap-3 slab bg-white p-5">
        <h3 className="font-sans! text-xl font-bold!">{t('unsaved.count', { count: changes.length })}</h3>
        <ChangeList changes={changes} />
      </section>
      {(problem || state === 'failed') && <Alert>{problem ?? t('client.failed')}</Alert>}
      <div className="flex flex-wrap gap-3">
        <Button look="action" className="flex-auto md:flex-none" disabled={state === 'saving'} onClick={() => void save()}>
          {t('unsaved.save')}
        </Button>
        <Button look="quiet" className="flex-auto md:flex-none" onClick={onClose}>
          {t('unsaved.goOn')}
        </Button>
      </div>
    </Sheet>
  )
}

/** Tells the coach that the client finished the plan first, and so its unsaved changes are gone. */
export function LostChanges({ client }: { client: ClientPage }) {
  const { t } = useTranslation()
  const name = useShortName(client)
  const see = useMutation(api.savedPlans.seeLost)
  const { save, state } = useSaving(() => see({ clientId: client.id }))
  if (!client.hasLostChanges) return null
  return (
    <div role="status" data-moves className="flex flex-wrap items-center justify-between gap-4 slab bg-card-c p-5">
      <p className="min-w-0 flex-[1_1_16rem] text-lg md:text-xl">{state === 'failed' ? t('client.failed') : t('unsaved.lost', { name })}</p>
      <Button className="flex-auto md:flex-none" disabled={state === 'saving'} onClick={() => void save()}>
        {t('unsaved.lostSeen')}
      </Button>
    </div>
  )
}
