import { useMutation, usePaginatedQuery, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { Check, MessageCircle } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { MAX_REMARKS_COUNTED, MAX_REPLIES } from '../../../convex/model/comments'
import type { Role } from '../../../convex/model/roles'
import { Alert } from '../../components/Alert'
import { Badge } from '../../components/Badge'
import { Button } from '../../components/Button'
import { Choice } from '../../components/Choice'
import { Message } from '../../components/Message'
import { Title } from '../../components/Title'
import { goBack } from '../../lib/path'
import { remarkCount } from '../../lib/remarks'
import { useIsPhone } from '../../lib/useIsPhone'
import { useSaving } from '../../lib/useSaving'
import { ClientHeader } from './ClientHeader'
import { ClientNotFound } from './ClientNotFound'
import { ChangeForm, CommentForm, MessageText, Subject, TextButton } from './Comments'
import { WriteRemark } from './WriteRemark'

type About = NonNullable<FunctionReturnType<typeof api.comments.remarksOf>>
type Remark = FunctionReturnType<typeof api.comments.current>['page'][number]
const LISTS = ['current', 'settled'] as const
type Shown = (typeof LISTS)[number]

const PAGE = 'mx-auto flex w-full max-w-[100rem] flex-1 flex-col gap-6 p-6 md:gap-8 md:px-12 min-[150rem]:max-w-[132rem]'

/** A client's remarks for their coach, who answers and settles them. */
export function ClientRemarks({ clientId }: { clientId: string }) {
  const { t } = useTranslation()
  const [shown, setShown] = useState<Shown>('current')
  const about = useQuery(api.comments.remarksOf, { clientId })
  if (about === undefined) return <Message>{t('backend.connecting')}</Message>
  if (about === null) return <ClientNotFound onBack={goBack} />
  return (
    <main className={PAGE}>
      <ClientHeader name={t('remarks.title')} text={about.name ?? t('home.noName')} onBack={goBack} />
      <div className="flex flex-col gap-6">
        <CurrentOrSettled about={about} shown={shown} onShow={setShown} />
        {LISTS.map((each) => (
          <RemarkList key={each} clientId={clientId} about={about} list={each} isShown={each === shown} viewer="coach" />
        ))}
      </div>
    </main>
  )
}

/** A client's own remarks, which they write, change and settle here. */
export function Remarks({ clientId }: { clientId: Id<'users'> }) {
  const { t } = useTranslation()
  const [shown, setShown] = useState<Shown>('current')
  const about = useQuery(api.comments.remarksOf, { clientId })
  if (!about) return <Message>{t('backend.connecting')}</Message>
  return (
    <main className={PAGE}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <Title>{t('remarks.title')}</Title>
          <p className="pt-1 text-lg md:text-2xl">{t('remarks.text')}</p>
        </div>
        <Button look="quiet" onClick={goBack}>
          {t('client.back')}
        </Button>
      </div>
      {/* The form is above the remarks on a phone, and beside them on a computer. */}
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr] lg:items-start">
        <div className="flex">
          <CurrentOrSettled about={about} shown={shown} onShow={setShown} />
        </div>
        <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <WriteRemark clientId={clientId} onSent={() => setShown('current')} />
        </div>
        {LISTS.map((each) => (
          <RemarkList key={each} clientId={clientId} about={about} list={each} isShown={each === shown} viewer="client" />
        ))}
      </div>
    </main>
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
type Writing = { kind: 'reply' | 'change'; id: Id<'comments'>; remark: Remark }

/** The remarks with the one being written in, which may have left them: its text would go with it. */
function withOpen(remarks: Remark[], open: Remark | undefined): Remark[] {
  if (!open || remarks.some(({ id }) => id === open.id)) return remarks
  const older = remarks.findIndex(({ at }) => at < open.at)
  return older === -1 ? [...remarks, open] : remarks.toSpliced(older, 0, open)
}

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
  const [isSettled, setIsSettled] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const items = useRef<HTMLUListElement>(null)
  /** The remark being settled, and its place in the list. */
  const leaving = useRef<{ id: Id<'comments'>; place: number } | null>(null)
  const settle = useMutation(api.comments.settle)
  const markRead = useMutation(api.comments.markRead)
  const itemOf = (id: Id<'comments'>) => items.current?.querySelector<HTMLElement>(`:scope > [data-id="${id}"]`)
  const { save: settleOne, state: settling } = useSaving(async (id: Id<'comments'>) => {
    setIsSettled(false)
    leaving.current = { id, place: remarks.findIndex((remark) => remark.id === id) }
    try {
      await settle({ id })
    } catch (error) {
      leaving.current = null
      throw error
    }
    setIsSettled(true)
  })
  const { save: read, state: reading } = useSaving(async (id: Id<'comments'>, button: HTMLElement) => {
    await markRead({ id })
    // The remark stays and its button goes, so the focus moves from one to the other.
    if (document.activeElement === button || document.activeElement === document.body) {
      itemOf(id)?.focus({ preventScroll: true })
    }
  })
  // A settled remark takes the focus with it, unless that has moved on. It then goes to the remark in
  // its place. The answer to settling comes before the list without the remark, so this waits for that.
  useLayoutEffect(() => {
    if (!leaving.current || itemOf(leaving.current.id)) return
    const rest = items.current?.children
    const near = rest?.[leaving.current.place] ?? rest?.[rest.length - 1] ?? box.current
    leaving.current = null
    if (document.activeElement === document.body) (near as HTMLElement | null)?.focus({ preventScroll: true })
  })

  // The remark being written in as it was last seen in the list.
  const seen = writing && results.find(({ id }) => id === writing.remark.id)
  if (writing && seen && seen !== writing.remark) setWriting({ ...writing, remark: seen })
  // A list starts folded each time it is opened.
  if (!isNeeded && isUnfolded) setIsUnfolded(false)

  const isFolded = isCurrent && isPhone && !isUnfolded
  const remarks = withOpen(isFolded ? results.slice(0, FIRST_ON_PHONE) : results, writing?.remark)
  if (!isNeeded || (status === 'LoadingFirstPage' && !writing)) return null

  const hidden = results.filter((remark) => !remarks.includes(remark))
  const left = Math.min(about[list], MAX_REMARKS_COUNTED) - (results.length - hidden.length)
  const showMore = () => {
    if (!hidden[0]) return loadMore(AT_ONCE[list])
    flushSync(() => setIsUnfolded(true))
    itemOf(hidden[0].id)?.focus({ preventScroll: true })
  }

  return (
    <div ref={box} hidden={!isShown} tabIndex={-1} className="flex min-w-0 flex-col gap-6 outline-none">
      <p role="status" className="sr-only">
        {isSettled && t('remarks.wasSettled')}
      </p>
      {(settling === 'failed' || reading === 'failed') && <Alert>{t('client.failed')}</Alert>}
      {/* Those shown may all be gone while there are older ones to load. */}
      {remarks.length === 0 && status === 'Exhausted' && (
        <p className="text-lg">{t(isCurrent ? 'remarks.noCurrent' : 'remarks.noSettled')}</p>
      )}
      {remarks.length > 0 && (
        <ul ref={items} className="flex max-w-3xl flex-col gap-5">
          {remarks.map((remark) => (
            <li key={remark.id} data-id={remark.id} tabIndex={-1} className="flex flex-col gap-2 outline-none">
              <RemarkThread
                remark={remark}
                viewer={viewer}
                writing={writing}
                onWrite={setWriting}
                onRead={(button) => void read(remark.id, button)}
                onSettle={isCurrent && writing?.remark.id !== remark.id ? () => void settleOne(remark.id) : undefined}
              />
            </li>
          ))}
        </ul>
      )}
      {(hidden.length > 0 || status !== 'Exhausted') && (
        <Button look="quiet" className="md:self-start" disabled={status === 'LoadingMore' && hidden.length === 0} onClick={showMore}>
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
    </div>
  )
}

/** One remark: what it is about, what the client wrote and the replies. One that is new to the coach is yellow. */
function RemarkThread({
  remark,
  viewer,
  writing,
  onWrite,
  onRead,
  onSettle,
}: {
  remark: Remark
  viewer: Role
  writing: Writing | null
  onWrite: (writing: Writing | null) => void
  onRead: (button: HTMLElement) => void
  /** Left out when it is settled already, or being written in. */
  onSettle?: () => void
}) {
  const { t } = useTranslation()
  const reply = useMutation(api.comments.reply)
  const { training, exercise, isNew, canWrite, replies, ...message } = remark
  const { id } = message
  const isUrgent = isNew && viewer === 'coach'
  const close = () => onWrite(null)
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
          onDone={close}
        />
      ) : (
        <MessageText message={message} isUrgent={isUrgent}>
          {message.isMine && canWrite && (
            <TextButton onClick={() => onWrite({ kind: 'change', id, remark })}>{t('comments.change')}</TextButton>
          )}
          {viewer === 'coach' && canWrite && replies.length < MAX_REPLIES && (
            <TextButton onClick={() => onWrite({ kind: 'reply', id, remark })}>{t('comments.reply')}</TextButton>
          )}
          {isUrgent && (
            <TextButton onClick={(event) => onRead(event.currentTarget)}>{t('remarks.markRead')}</TextButton>
          )}
          {onSettle && (
            <TextButton icon={Check} onClick={onSettle}>
              {t('remarks.settle')}
            </TextButton>
          )}
        </MessageText>
      )}
      {replies.length > 0 && (
        <ul aria-label={t('comments.replies')} className="flex flex-col gap-2 pl-6 md:pl-10">
          {replies.map((each) => (
            <li key={each.id}>
              {isOpen('change', each.id) ? (
                <ChangeForm
                  message={each}
                  label={t('comments.yourReply')}
                  warning={t('comments.removeWarning')}
                  onDone={close}
                />
              ) : (
                <MessageText message={each} onChange={canWrite ? () => onWrite({ kind: 'change', id: each.id, remark }) : undefined} />
              )}
            </li>
          ))}
        </ul>
      )}
      {isOpen('reply', id) && (
        <div className="pl-6 md:pl-10">
          <CommentForm label={t('comments.yourReply')} onSave={(text) => reply({ to: id, text })} onDone={close} />
        </div>
      )}
    </>
  )
}
