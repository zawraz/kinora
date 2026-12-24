import { useMutation, usePaginatedQuery, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { Check, MessageCircle } from 'lucide-react'
import { useRef, useState } from 'react'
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
import { useIsPhone } from '../../lib/useIsPhone'
import { useSaving } from '../../lib/useSaving'
import { ClientHeader } from './ClientHeader'
import { ClientNotFound } from './ClientNotFound'
import { ChangeForm, CommentForm, MessageText, Subject, TextButton } from './Comments'
import { WriteRemark } from './WriteRemark'

type About = NonNullable<FunctionReturnType<typeof api.comments.remarksOf>>
type Remark = FunctionReturnType<typeof api.comments.current>['page'][number]
type Shown = 'current' | 'settled'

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
        <RemarkList key={shown} clientId={clientId} about={about} shown={shown} viewer="coach" />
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
        <RemarkList key={shown} clientId={clientId} about={about} shown={shown} viewer="client" />
      </div>
    </main>
  )
}

function CurrentOrSettled({ about, shown, onShow }: { about: About; shown: Shown; onShow: (shown: Shown) => void }) {
  const { t } = useTranslation()
  return (
    <Choice
      label={t('remarks.shown')}
      options={(['current', 'settled'] as const).map((value) => ({
        value,
        label: t(`remarks.${value}`, { number: `${about[value]}${plusFor(about[value])}` }),
      }))}
      value={shown}
      onChange={onShow}
    />
  )
}

/** They are counted only so far; past that a number has a plus. */
const plusFor = (count: number) => (count >= MAX_REMARKS_COUNTED ? '+' : '')

/** How many current remarks a phone starts with. */
const FIRST_ON_PHONE = 3
/** How many are loaded at a time. The current ones are all to be seen, so many come at once. */
const AT_ONCE: Record<Shown, number> = { current: 50, settled: 10 }

/** The one form that is open: a reply to a remark, or a change to one's own message. */
type Writing = { kind: 'reply' | 'change'; id: Id<'comments'> }

/** The current remarks, the latest at the top, or the settled ones, and what can be done with them. */
function RemarkList({
  clientId,
  about,
  shown,
  viewer,
}: {
  clientId: string
  about: About
  shown: Shown
  viewer: Role
}) {
  const { t } = useTranslation()
  const isPhone = useIsPhone()
  const isCurrent = shown === 'current'
  const { results, status, loadMore } = usePaginatedQuery(
    isCurrent ? api.comments.current : api.comments.settled,
    { clientId },
    { initialNumItems: AT_ONCE[shown] },
  )
  const [isUnfolded, setIsUnfolded] = useState(false)
  const [writing, setWriting] = useState<Writing | null>(null)
  const [isSettled, setIsSettled] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const settle = useMutation(api.comments.settle)
  const markRead = useMutation(api.comments.markRead)
  const { save: act, state } = useSaving(async (change: 'settle' | 'markRead', id: Id<'comments'>, button: HTMLElement) => {
    const item = button.closest('li')
    setIsSettled(false)
    await (change === 'settle' ? settle : markRead)({ id })
    setIsSettled(change === 'settle')
    // The button goes away with the change. The focus stays near, unless it has moved on.
    if (document.activeElement !== document.body && document.activeElement !== button) return
    const near = item?.isConnected ? item : box.current
    near?.focus({ preventScroll: true })
  })
  if (status === 'LoadingFirstPage') return null

  const isFolded = isCurrent && isPhone && !isUnfolded && results.length > FIRST_ON_PHONE
  const remarks = isFolded ? results.slice(0, FIRST_ON_PHONE) : results
  const left = about[shown] - remarks.length
  const showMore = () => {
    if (!isFolded) return loadMore(AT_ONCE[shown])
    flushSync(() => setIsUnfolded(true))
    ;(list.current?.children[FIRST_ON_PHONE] as HTMLElement | undefined)?.focus({ preventScroll: true })
  }

  return (
    <div ref={box} tabIndex={-1} className="flex min-w-0 flex-col gap-6 outline-none">
      <p role="status" className="sr-only">
        {isSettled && t('remarks.wasSettled')}
      </p>
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      {/* Those shown may all be gone while there are older ones to load. */}
      {remarks.length === 0 && status === 'Exhausted' && (
        <p className="text-lg">{t(isCurrent ? 'remarks.noCurrent' : 'remarks.noSettled')}</p>
      )}
      {remarks.length > 0 && (
        <ul ref={list} className="flex max-w-3xl flex-col gap-5">
          {remarks.map((remark) => (
            <li key={remark.id} tabIndex={-1} className="flex flex-col gap-2 outline-none">
              <RemarkThread
                remark={remark}
                viewer={viewer}
                writing={writing}
                onWrite={setWriting}
                onRead={(button) => void act('markRead', remark.id, button)}
                onSettle={isCurrent ? (button) => void act('settle', remark.id, button) : undefined}
              />
            </li>
          ))}
        </ul>
      )}
      {(isFolded || status !== 'Exhausted') && (
        <Button look="quiet" className="md:self-start" disabled={status === 'LoadingMore'} onClick={showMore}>
          {left > 0 ? t('comments.moreLeft', { number: `${left}${plusFor(about[shown])}` }) : t('comments.more')}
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
  remark: { training, exercise, isNew, canWrite, replies, ...message },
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
  /** Left out when it is settled already. */
  onSettle?: (button: HTMLElement) => void
}) {
  const { t } = useTranslation()
  const reply = useMutation(api.comments.reply)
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
            <TextButton onClick={() => onWrite({ kind: 'change', id })}>{t('comments.change')}</TextButton>
          )}
          {viewer === 'coach' && canWrite && replies.length < MAX_REPLIES && (
            <TextButton onClick={() => onWrite({ kind: 'reply', id })}>{t('comments.reply')}</TextButton>
          )}
          {isUrgent && (
            <TextButton onClick={(event) => onRead(event.currentTarget)}>{t('remarks.markRead')}</TextButton>
          )}
          {onSettle && (
            <TextButton icon={Check} onClick={(event) => onSettle(event.currentTarget)}>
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
                <MessageText message={each} onChange={canWrite ? () => onWrite({ kind: 'change', id: each.id }) : undefined} />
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
