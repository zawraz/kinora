import { optimisticallyUpdateValueInPaginatedQuery, useMutation, usePaginatedQuery, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { Lock, Pencil } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { VISIT_KINDS, type VisitFields } from '../../../convex/model/visits'
import { Alert } from '../../components/Alert'
import { Badge } from '../../components/Badge'
import { Block } from '../../components/Block'
import { Button } from '../../components/Button'
import { ICON_BUTTON } from '../../components/classes'
import { Message } from '../../components/Message'
import { Page, PageHeader } from '../../components/Page'
import { Said } from '../../components/Said'
import { ShowMore } from '../../components/ShowMore'
import { currentLanguage } from '../../i18n'
import { formatPastDay, today } from '../../lib/dates'
import { clientPath, goBack, goTo, VISITS } from '../../lib/path'
import { useFailure, type Failures } from '../../lib/useFailure'
import { useFocusAfterLeaving } from '../../lib/useFocusAfterLeaving'
import { useOpenItem, withOpen } from '../../lib/useOpenItem'
import { useToday } from '../../lib/useToday'
import { isVisitGone, visitProblem } from '../../lib/visits'
import { ClientHeader } from './ClientHeader'
import { ClientNotFound } from './ClientNotFound'
import { DoneHeadline, VisitSheet } from './VisitSheet'

type Visit = FunctionReturnType<typeof api.visits.ofClient>['page'][number]
/** What a client gets of a visit. */
type PublicVisit = FunctionReturnType<typeof api.visits.mine>['page'][number]

/** The visit that was saved last, and its day. */
type Saved = { id: Id<'visits'>; date: string }

/** How many visits come at a time. */
const AT_ONCE = 10
const LIST = 'grid gap-4 md:gap-6 lg:grid-cols-2'

/** What a coach has written down about a client's visits, to add to and change. */
export function ClientVisits({ clientId }: { clientId: string }) {
  const { t } = useTranslation()
  const about = useQuery(api.visits.about, { clientId })
  const [isAdding, setIsAdding] = useState(false)
  const [saved, setSaved] = useState<Saved | null>(null)
  const failures = useFailure(visitProblem)
  if (about === undefined) return <Message>{t('backend.connecting')}</Message>
  if (about === null) return <ClientNotFound onBack={goBack} />
  const { id, name, firstName } = about
  const openNew = () => {
    setSaved(null)
    setIsAdding(true)
  }
  return (
    <Page>
      <ClientHeader
        name={t('visits.title')}
        text={name ?? t('home.noName')}
        action={<Button onClick={openNew}>{t('visits.add')}</Button>}
        onBack={goBack}
      />
      <VisitsToChange clientId={id} firstName={firstName} saved={saved} onSaved={setSaved} {...failures} />
      {isAdding && (
        <NewVisit
          clientId={id}
          firstName={firstName}
          onSaved={setSaved}
          {...failures}
          onClose={() => setIsAdding(false)}
        />
      )}
    </Page>
  )
}

/** The client's own visits, only the public ones and only to read. */
export function Visits() {
  const { t } = useTranslation()
  const list = useRef<HTMLUListElement>(null)
  const { results, status, loadMore } = usePaginatedQuery(api.visits.mine, {}, { initialNumItems: AT_ONCE })
  return (
    <Page>
      <PageHeader title={t('visits.yours')} />
      {results.length === 0 && status === 'Exhausted' && <p className="text-lg">{t('visits.none')}</p>}
      {results.length > 0 && (
        <ul ref={list} className={LIST}>
          {results.map((visit, index) => (
            <li key={visit.id} data-id={visit.id} tabIndex={-1} className="min-w-0 outline-none">
              <VisitCard visit={visit} isLatest={index === 0}>
                <Done text={visit.done} />
              </VisitCard>
            </li>
          ))}
        </ul>
      )}
      <ShowMore list={list} status={status} onMore={() => loadMore(AT_ONCE)} />
    </Page>
  )
}

/** The last visit in About, private or public. It stays without any, as the way to write the first one. */
export function ClientLastVisit({ clientId }: { clientId: Id<'users'> }) {
  const visit = useQuery(api.visits.last, { clientId })
  return visit === undefined ? null : <LastVisitBlock visit={visit} path={clientPath(clientId, 'visits')} />
}

/** The last public visit on the client's main screen, if there is one. */
export function LastVisit() {
  const visit = useQuery(api.visits.myLast, {})
  return visit ? <LastVisitBlock visit={visit} path={VISITS} /> : null
}

function LastVisitBlock({ visit, path }: { visit: Omit<PublicVisit, 'id'> | null; path: string }) {
  const { t } = useTranslation()
  const now = useToday()
  return (
    <Block title={t('visits.last')} aside={visit && <Badge word={t(`visits.kinds.${visit.kind}`)} />} look="bg-card-b">
      {visit ? (
        <p className="line-clamp-5 text-lg whitespace-pre-wrap wrap-anywhere">
          <strong>{formatPastDay(visit.date, now, currentLanguage())}.</strong> {visit.done}
        </p>
      ) : (
        <p className="text-lg">{t('visits.none')}</p>
      )}
      <Button look="quiet" className="min-h-12! self-start py-2" onClick={() => goTo(path)}>
        {t('visits.all')}
      </Button>
    </Block>
  )
}

function NewVisit({
  clientId,
  firstName,
  onSaved,
  attempt,
  onClose,
}: {
  clientId: Id<'users'>
  firstName: string | null
  onSaved: (saved: Saved) => void
  onClose: () => void
} & Failures) {
  const create = useMutation(api.visits.create)
  const [empty] = useState<VisitFields>(() => ({ date: today(), kind: VISIT_KINDS[0]!, done: '', next: '', isPublic: false }))
  return (
    <VisitSheet
      visit={empty}
      firstName={firstName}
      onSave={(changes) =>
        attempt({ about: 'new' }, async () => {
          const visit = { ...empty, ...changes }
          onSaved({ id: await create({ clientId, ...visit }), date: visit.date })
        })
      }
      onClose={onClose}
    />
  )
}

/** The coach's list. A visit whose form is open stays until it is closed. */
function VisitsToChange({
  clientId,
  firstName,
  saved,
  onSaved,
  attempt,
  failureAt,
}: {
  clientId: Id<'users'>
  firstName: string | null
  saved: Saved | null
  onSaved: (saved: Saved | null) => void
} & Failures) {
  const { t } = useTranslation()
  const now = useToday()
  const { results, status, loadMore } = usePaginatedQuery(api.visits.ofClient, { clientId }, { initialNumItems: AT_ONCE })
  const { list, rest, leave, keep } = useFocusAfterLeaving<HTMLDivElement>()
  const [changed, setChanged] = useState<Id<'visits'> | null>(null)
  const [said, setSaid] = useState('')
  const open = useOpenItem(results, changed)
  const shown = withOpen(results, open, 'newest')
  const update = useMutation(api.visits.update)
  const remove = useMutation(api.visits.remove)
  // Its day may be older than those loaded so far; it is then nowhere to be seen.
  const isOutOfSight =
    saved !== null && (status === 'CanLoadMore' || status === 'LoadingMore') && !results.some(({ id }) => id === saved.id)

  const change = (id: Id<'visits'>) => {
    onSaved(null)
    setChanged(id)
  }

  return (
    <div ref={rest} tabIndex={-1} className="flex flex-col gap-6 outline-none">
      <Said text={said} />
      <p
        role="status"
        className={
          isOutOfSight ? 'sticky top-[calc(var(--spacing-header)+0.75rem)] z-10 slab bg-panel p-4 text-lg md:self-start' : 'sr-only'
        }
      >
        {isOutOfSight && t('visits.savedUnder', { date: formatPastDay(saved.date, now, currentLanguage()) })}
      </p>
      {shown.length === 0 && status === 'Exhausted' && <p className="text-lg">{t('visits.none')}</p>}
      {shown.length > 0 && (
        <ul ref={list} className={LIST}>
          {shown.map((visit, index) => (
            <li key={visit.id} data-id={visit.id} tabIndex={-1} className="min-w-0 outline-none">
              <VisitToChange
                clientId={clientId}
                visit={visit}
                isLatest={index === 0}
                onChange={() => change(visit.id)}
                attempt={attempt}
                failureAt={failureAt}
              />
            </li>
          ))}
        </ul>
      )}
      <ShowMore list={list} status={status} onMore={() => loadMore(AT_ONCE)} />
      {open && (
        <VisitSheet
          key={open.id}
          visit={open}
          firstName={firstName}
          onSave={(changes) =>
            attempt({ about: open.id }, async () => {
              await update({ id: open.id, ...changes })
              onSaved({ id: open.id, date: changes.date ?? open.date })
            })
          }
          onRemove={() =>
            attempt({ about: open.id }, async () => {
              setSaid('')
              await leave(open.id, async () => {
                try {
                  await remove({ id: open.id })
                } catch (error) {
                  // Deleted elsewhere already, which is as good.
                  if (!isVisitGone(error)) throw error
                }
              })
              setSaid(t('visits.wasRemoved'))
            })
          }
          onClose={() => {
            keep(open.id)
            setChanged(null)
          }}
        />
      )}
    </div>
  )
}

/** A visit for the coach, with the switch between private and public and the note for next time. */
function VisitToChange({
  clientId,
  visit,
  isLatest,
  onChange,
  attempt,
  failureAt,
}: {
  clientId: Id<'users'>
  visit: Visit
  isLatest: boolean
  onChange: () => void
} & Failures) {
  const { t } = useTranslation()
  const now = useToday()
  // The switch moves at once, and goes back by itself when the change is refused.
  const update = useMutation(api.visits.update).withOptimisticUpdate((store, { id, isPublic }) => {
    if (isPublic === undefined) return
    optimisticallyUpdateValueInPaginatedQuery(store, api.visits.ofClient, { clientId }, (each) =>
      each.id === id ? { ...each, isPublic } : each,
    )
  })
  const failure = failureAt(visit.id)
  /** For a screen reader; two visits may be on one day. */
  const name = `${formatPastDay(visit.date, now, currentLanguage())}, ${t(`visits.kinds.${visit.kind}`)}`

  return (
    <VisitCard
      visit={visit}
      isLatest={isLatest}
      action={
        <button
          type="button"
          data-opener
          aria-label={t('visits.change', { name })}
          className={`h-12 ${ICON_BUTTON}`}
          onClick={onChange}
        >
          <Pencil aria-hidden className="size-5" />
        </button>
      }
    >
      <div className="flex flex-col gap-2">
        <DoneHeadline
          name={name}
          isPublic={visit.isPublic}
          onChange={(isPublic) => {
            if (isPublic === visit.isPublic) return
            void attempt({ about: visit.id, at: visit.id }, () => update({ id: visit.id, isPublic }))
          }}
        >
          <strong className="md:text-lg">{t('visits.done')}</strong>
        </DoneHeadline>
        {failure && <Alert>{failure}</Alert>}
        <Done text={visit.done} />
      </div>
      {visit.next && (
        <p className="mt-auto flex items-start gap-2 border-2 border-ink bg-white/60 px-3 py-2 text-lg">
          <Lock role="img" aria-label={t('visits.onlyYou')} className="mt-1 size-5 flex-none" />
          <span className="min-w-0 whitespace-pre-wrap wrap-anywhere">
            <strong>{t('visits.next')}</strong> {visit.next}
          </span>
        </p>
      )}
    </VisitCard>
  )
}

const Done = ({ text }: { text: string }) => <p className="text-lg whitespace-pre-wrap wrap-anywhere">{text}</p>

/** The frame of a visit: its day, its kind and what is below them. The latest one is blue. */
function VisitCard({
  visit,
  isLatest,
  action,
  children,
}: {
  visit: Pick<PublicVisit, 'date' | 'kind'>
  isLatest: boolean
  action?: ReactNode
  children: ReactNode
}) {
  const { t } = useTranslation()
  const now = useToday()
  return (
    <article className={`flex h-full min-w-0 flex-col gap-4 slab p-4 md:p-5 ${isLatest ? 'bg-card-b' : 'bg-card-a'}`}>
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-2">
          <h2 className="text-xl font-extrabold md:text-2xl">{formatPastDay(visit.date, now, currentLanguage())}</h2>
          <span className="flex flex-wrap gap-2">
            <Badge word={t(`visits.kinds.${visit.kind}`)} />
            {isLatest && <Badge word={t('visits.latest')} isDark />}
          </span>
        </div>
        {action}
      </header>
      {children}
    </article>
  )
}
