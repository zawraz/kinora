import { useMutation, usePaginatedQuery, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { Check, MessageCircle, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { MAX_REMARKS_COUNTED, MAX_REPLIES } from '../../../convex/model/comments'
import type { Role } from '../../../convex/model/roles'
import { Alert } from '../../components/Alert'
import { AreaConnecting, AreaHeader } from '../../components/Area'
import { Badge } from '../../components/Badge'
import { Button } from '../../components/Button'
import { Choice } from '../../components/Choice'
import { Moving } from '../../components/Moving'
import { Page } from '../../components/Page'
import { goBack } from '../../lib/path'
import { remarkCount } from '../../lib/remarks'
import { useFocusAfterLeaving } from '../../lib/useFocusAfterLeaving'
import { useFocusOnMore } from '../../lib/useFocusOnMore'
import { useIsPhone } from '../../lib/useIsPhone'
import { useOpenItem, withOpen } from '../../lib/useOpenItem'
import { useSaving } from '../../lib/useSaving'
import { ClientConnecting, ClientHeader } from './ClientHeader'
import { ClientNotFound } from './ClientNotFound'
import { ChangeForm, CommentForm, MessageText, Subject, TextButton } from './Comments'
import { WriteRemark } from './WriteRemark'

type About = NonNullable<FunctionReturnType<typeof api.comments.remarksOf>>
type Remark = FunctionReturnType<typeof api.comments.current>['page'][number]
const LISTS = ['current', 'settled'] as const
type Shown = (typeof LISTS)[number]

/** Everything a client wrote, for their coach, who answers and settles them, or takes that back. */
export function ClientRemarks({ clientId }: { clientId: string }) {
  const [shown, setShown] = useState<Shown>('current')
  const about = useQuery(api.comments.remarksOf, { clientId })
  if (about === undefined) return <ClientConnecting clientId={clientId} page="remarks" />
  if (about === null) return <ClientNotFound onBack={goBack} />
  return (
    <Page>
      <ClientHeader clientId={clientId} page="remarks" name={about.name} />
      <div className="flex flex-col gap-6">
        <CurrentOrSettled about={about} shown={shown} onShow={setShown} />
        {LISTS.map((each) => (
          <RemarkList key={each} clientId={clientId} about={about} list={each} isShown={each === shown} viewer="coach" />
        ))}
      </div>
    </Page>
  )
}

/** A client's own messages, which they write, change and settle here. */
export function Remarks({ clientId }: { clientId: Id<'users'> }) {
  const [shown, setShown] = useState<Shown>('current')
  const about = useQuery(api.comments.remarksOf, { clientId })
  const hasCoach = useQuery(api.coachings.coach) !== null
  if (!about) return <AreaConnecting page="remarks" />
  return (
    <Page>
      <AreaHeader page="remarks" />
      {/* The form is above the remarks on a phone, and beside them on a computer. */}
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr] lg:items-start">
        <div className="flex">
          <CurrentOrSettled about={about} shown={shown} onShow={setShown} />
        </div>
        <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {/* Without a coach there is no one to write to. */}
          {hasCoach && <WriteRemark clientId={clientId} onSent={() => setShown('current')} />}
        </div>
        {LISTS.map((each) => (
          <RemarkList key={each} clientId={clientId} about={about} list={each} isShown={each === shown} viewer="client" />
        ))}
      </div>
    </Page>
  )
}

function CurrentOrSettled({ about, shown, onShow }: { about: About; shown: Shown; onShow: (shown: Shown) => void }) {
  const { t } = useTranslation()
  return (
    <Choice
      label={t('remarks.shown')}
      options={LISTS.map((value) => ({
        value,
        label: t(`remarks.${value}`, { number: remarkCount(about[value]) }),
      }))}
      value={shown}
      onChange={onShow}
    />
  )
}

/** How many current remarks a phone starts with. */
const FIRST_ON_PHONE = 3
/** How many are loaded at a time. The current ones are all to be seen, so many come at once. */
const AT_ONCE: Record<Shown, number> = { current: 50, settled: 10 }

/** The one form that is open: a reply to a remark, or a change to one's own message. `remark` is the one it is in. */
type Writing = { kind: 'reply' | 'change'; id: Id<'comments'>; remark: Id<'comments'> }

/**
 * The current remarks, the latest at the top, or the settled ones, and what can be done with them. One
 * that isn't shown stays only while something is being written in it.
 */
function RemarkList({
  clientId,
  about,
  list,
  isShown,
  viewer,
}: {
  clientId: string
  about: About
  list: Shown
  isShown: boolean
  viewer: Role
}) {
  const { t } = useTranslation()
  const isPhone = useIsPhone()
  const isCurrent = list === 'current'
  const [writing, setWriting] = useState<Writing | null>(null)
  const isNeeded = isShown || writing !== null
  const { results, status, loadMore } = usePaginatedQuery(
    isCurrent ? api.comments.current : api.comments.settled,
    isNeeded ? { clientId } : 'skip',
    { initialNumItems: AT_ONCE[list] },
  )
  const [isUnfolded, setIsUnfolded] = useState(false)
  const [isMoved, setIsMoved] = useState(false)
  const { list: items, rest: box, itemOf, leave } = useFocusAfterLeaving<HTMLDivElement>()
  const focusOnMore = useFocusOnMore(items, status === 'Exhausted')
  // Settles a current one, or makes a settled one current again; either way it leaves this list.
  const move = useMutation(isCurrent ? api.comments.settle : api.comments.makeCurrent)
  const markRead = useMutation(api.comments.markRead)
  const { save: moveOne, state: moving } = useSaving(async (id: Id<'comments'>) => {
    setIsMoved(false)
    await leave(id, () => move({ id }))
    setIsMoved(true)
  })
  const { save: read, state: reading } = useSaving(async (id: Id<'comments'>, button: HTMLElement) => {
    await markRead({ id })
    // The remark stays and its button goes, so the focus moves from one to the other.
    if (document.activeElement === button || document.activeElement === document.body) {
      itemOf(id)?.focus({ preventScroll: true })
    }
  })
  const open = useOpenItem(results, writing?.remark ?? null)
  // A list starts folded each time it is opened.
  if (!isNeeded && isUnfolded) setIsUnfolded(false)

  const isFolded = isCurrent && isPhone && !isUnfolded
  const remarks = withOpen(isFolded ? results.slice(0, FIRST_ON_PHONE) : results, open, 'newest')
  if (!isNeeded || (status === 'LoadingFirstPage' && !writing)) return null

  const hidden = results.filter((remark) => !remarks.includes(remark))
  const left = Math.min(about[list], MAX_REMARKS_COUNTED) - (results.length - hidden.length)
  const showMore = (button: HTMLElement) => {
    if (!hidden[0]) {
      focusOnMore(button)
      return loadMore(AT_ONCE[list])
    }
    flushSync(() => setIsUnfolded(true))
    itemOf(hidden[0].id)?.focus({ preventScroll: true })
  }

  return (
    <Moving ref={box} hidden={!isShown} tabIndex={-1} className="flex min-w-0 flex-col gap-6 outline-none">
      <p role="status" className="sr-only">
        {isMoved && t(isCurrent ? 'remarks.wasSettled' : 'remarks.isCurrentAgain')}
      </p>
      {(moving === 'failed' || reading === 'failed') && <Alert>{t('client.failed')}</Alert>}
      {/* Those shown may all be gone while there are older ones to load. */}
      {remarks.length === 0 && status === 'Exhausted' && (
        <p className="text-lg">{t(isCurrent ? 'remarks.noCurrent' : 'remarks.noSettled')}</p>
      )}
      {remarks.length > 0 && (
        <Moving as="ul" ref={items} className="flex max-w-3xl flex-col gap-5">
          {remarks.map((remark) => (
            <Moving as="li" key={remark.id} data-id={remark.id} tabIndex={-1} className="flex flex-col gap-2 outline-none">
              <RemarkThread
                remark={remark}
                viewer={viewer}
                writing={writing}
                onWrite={setWriting}
                onClose={(id) => setWriting((now) => (now?.id === id ? null : now))}
                onRead={(button) => void read(remark.id, button)}
                isCurrent={isCurrent}
                onMove={writing?.remark !== remark.id ? () => void moveOne(remark.id) : undefined}
              />
            </Moving>
          ))}
        </Moving>
      )}
      {(hidden.length > 0 || status !== 'Exhausted') && (
        <Button look="quiet" className="md:self-start" disabled={status === 'LoadingMore' && hidden.length === 0} onClick={(event) => showMore(event.currentTarget)}>
          {left > 0 ? t('comments.moreLeft', { number: remarkCount(about[list], left) }) : t('comments.more')}
        </Button>
      )}
      {isCurrent && remarks.length > 0 && (
        <p className="max-w-3xl">
          {viewer === 'client'
            ? t('remarks.note')
            : about.firstName
              ? t('remarks.noteCoach', { name: about.firstName })
              : t('remarks.noteNoName')}
        </p>
      )}
    </Moving>
  )
}

/** One remark: what it is about, what the client wrote and the replies. One that is new to the coach is yellow. */
function RemarkThread({
  remark,
  viewer,
  writing,
  onWrite,
  onClose,
  onRead,
  isCurrent,
  onMove,
}: {
  remark: Remark
  viewer: Role
  writing: Writing | null
  onWrite: (writing: Writing) => void
  /** Closes the form about a message, unless another one is open by then. */
  onClose: (id: Id<'comments'>) => void
  onRead: (button: HTMLElement) => void
  isCurrent: boolean
  /** Settles a current one, or makes a settled one current. Left out while it is being written in. */
  onMove?: () => void
}) {
  const { t } = useTranslation()
  const reply = useMutation(api.comments.reply)
  const { training, exercise, isNew, canWrite, replies, ...message } = remark
  const { id } = message
  const isUrgent = isNew && viewer === 'coach'
  const isOpen = (kind: Writing['kind'], id: Id<'comments'>) => writing?.kind === kind && writing.id === id

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Subject training={training} exercise={exercise} />
        {isUrgent && <Badge icon={MessageCircle} word={t('remarks.new')} isDark />}
      </div>
      {isOpen('change', id) ? (
        <ChangeForm
          message={message}
          label={t('remarks.yours')}
          warning={t(replies.length > 0 ? 'remarks.removeWithReplies' : 'comments.removeWarning')}
          onDone={() => onClose(id)}
        />
      ) : (
        <MessageText message={message} isUrgent={isUrgent}>
          {message.isMine && canWrite && (
            <TextButton onClick={() => onWrite({ kind: 'change', id, remark: id })}>{t('comments.change')}</TextButton>
          )}
          {viewer === 'coach' && canWrite && replies.length < MAX_REPLIES && (
            <TextButton onClick={() => onWrite({ kind: 'reply', id, remark: id })}>{t('comments.reply')}</TextButton>
          )}
          {isUrgent && (
            <TextButton onClick={(event) => onRead(event.currentTarget)}>{t('remarks.markRead')}</TextButton>
          )}
          {onMove && (
            <TextButton icon={isCurrent ? Check : Undo2} onClick={onMove}>
              {t(isCurrent ? 'remarks.settle' : 'remarks.makeCurrent')}
            </TextButton>
          )}
        </MessageText>
      )}
      {replies.length > 0 && (
        <Moving as="ul" aria-label={t('comments.replies')} className="flex flex-col gap-2 pl-6 md:pl-10">
          {replies.map((each) => (
            <Moving as="li" key={each.id}>
              {isOpen('change', each.id) ? (
                <ChangeForm
                  message={each}
                  label={t('comments.yourReply')}
                  warning={t('comments.removeWarning')}
                  onDone={() => onClose(each.id)}
                />
              ) : (
                <MessageText message={each} onChange={canWrite ? () => onWrite({ kind: 'change', id: each.id, remark: id }) : undefined} />
              )}
            </Moving>
          ))}
        </Moving>
      )}
      {isOpen('reply', id) && (
        <div className="pl-6 md:pl-10">
          <CommentForm label={t('comments.yourReply')} onSave={(text) => reply({ to: id, text })} onDone={() => onClose(id)} />
        </div>
      )}
    </>
  )
}
