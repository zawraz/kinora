import { useMutation, usePaginatedQuery, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { useLayoutEffect, useRef, useState, type ComponentType, type MouseEventHandler, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Id } from '../../../convex/_generated/dataModel'
import { api } from '../../../convex/_generated/api'
import { MAX_COMMENT, MAX_REMARKS_COUNTED, MAX_REPLIES } from '../../../convex/model/comments'
import type { Role } from '../../../convex/model/roles'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { InlineOffer, NotificationOffer } from '../../components/NotificationOffer'
import { Remove } from '../../components/Remove'
import { SaveButtons } from '../../components/SaveButtons'
import { currentLanguage } from '../../i18n'
import { formatMoment } from '../../lib/dates'
import { authorName } from '../../lib/names'
import { useCommentOffer } from '../../lib/notificationOffers'
import { remarkCount } from '../../lib/remarks'
import { useFocusAfterLeaving } from '../../lib/useFocusAfterLeaving'
import { useOpenItem, withOpen } from '../../lib/useOpenItem'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'
import { useUnsaved } from '../../lib/unsaved'
import { INPUT } from '../../components/classes'

type Thread = FunctionReturnType<typeof api.comments.list>[number]
type Message = Thread['replies'][number]

/** The one form that is open: a new comment, a reply to a comment, or a change to either. */
type Writing = { kind: 'new' } | { kind: 'reply' | 'change'; id: Id<'comments'> }

/**
 * What the client wrote about an exercise, or about the training itself without one, with the
 * coach's replies. The client can add comments, the coach can answer them. `onWriting` tells whether
 * there is typing to lose.
 */
export function Comments({
  trainingId,
  exerciseId,
  viewer,
  isFirst = false,
  onWriting,
}: {
  trainingId: Id<'trainings'>
  exerciseId?: Id<'exercises'>
  viewer: Role
  /** Further down a sheet, which opens at them. */
  isFirst?: boolean
  onWriting?: (isWriting: boolean) => void
}) {
  const { t } = useTranslation()
  const threads = useQuery(api.comments.list, { trainingId, exerciseId })
  const [writing, setWriting] = useState<Writing | null>(null)
  const create = useMutation(api.comments.create)
  const reply = useMutation(api.comments.reply)
  const markRead = useMutation(api.comments.markRead)
  const { save: read, state: reading } = useSaving((id: Id<'comments'>) => markRead({ id }))
  const offer = useCommentOffer()
  const isWriting = writing !== null
  useLayoutEffect(() => onWriting?.(isWriting), [onWriting, isWriting])
  const close = () => setWriting(null)
  // The answer may come once the message has left the list, or when another form is open.
  const closeChange = (id: Id<'comments'>) => setWriting((now) => (now?.kind === 'change' && now.id === id ? null : now))
  const isOpen = (kind: 'reply' | 'change', id: Id<'comments'>) => writing?.kind === kind && writing.id === id

  const isShown = !!threads && (viewer === 'client' || threads.length > 0)
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    if (!isFirst || !isShown) return
    heading.current!.focus({ preventScroll: true })
    heading.current!.scrollIntoView?.({ block: 'start' })
  }, [isFirst, isShown])

  if (!isShown) return null

  const show = (message: Message, label: string, warning: string, answer?: ReactNode) =>
    isOpen('change', message.id) ? (
      <ChangeForm message={message} label={label} warning={warning} onDone={() => closeChange(message.id)} />
    ) : (
      <MessageText message={message} onChange={() => setWriting({ kind: 'change', id: message.id })}>
        {answer}
      </MessageText>
    )

  return (
    <section className="flex max-w-3xl flex-col gap-4">
      <h3 ref={heading} tabIndex={-1} className="text-xl font-bold outline-none md:text-2xl">
        {t('comments.title')}
      </h3>
      {reading === 'failed' && <Alert>{t('client.failed')}</Alert>}
      {threads.length > 0 && (
        <ul className="flex flex-col gap-4">
          {threads.map((thread) => (
            <li key={thread.id} className="flex flex-col gap-2">
              {show(
                thread,
                t('comments.yours'),
                t(thread.replies.length > 0 ? 'comments.removeWithReplies' : 'comments.removeWarning'),
                viewer === 'coach' && (
                  <>
                    {thread.replies.length < MAX_REPLIES && (
                      <TextButton onClick={() => setWriting({ kind: 'reply', id: thread.id })}>{t('comments.reply')}</TextButton>
                    )}
                    {thread.isNew && (
                      <TextButton onClick={() => void read(thread.id)}>{t('comments.markRead')}</TextButton>
                    )}
                  </>
                ),
              )}
              {thread.replies.length > 0 && (
                <ul aria-label={t('comments.replies')} className="flex flex-col gap-2 pl-6 md:pl-10">
                  {thread.replies.map((message) => (
                    <li key={message.id}>{show(message, t('comments.yourReply'), t('comments.removeWarning'))}</li>
                  ))}
                </ul>
              )}
              {isOpen('reply', thread.id) && (
                <div className="pl-6 md:pl-10">
                  <CommentForm
                    label={t('comments.yourReply')}
                    onSave={(text) => reply({ to: thread.id, text })}
                    onDone={close}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {/* The gap below it closes with it. */}
      <div className="-mb-4 empty:hidden">
        <InlineOffer isOpen={offer.isOpen}>
          <div className="pb-4">
            <div className="border-3 border-ink bg-panel p-4 md:max-w-md">
              <NotificationOffer onAnswered={offer.onAnswered} />
            </div>
          </div>
        </InlineOffer>
      </div>
      {viewer === 'client' &&
        (writing?.kind === 'new' ? (
          <CommentForm
            label={t('comments.yours')}
            onSave={async (text) => {
              await create({ trainingId, exerciseId, text })
              offer.onWritten()
            }}
            onDone={close}
          />
        ) : (
          <Button look="quiet" className="self-start" onClick={() => setWriting({ kind: 'new' })}>
            {t('comments.add')}
          </Button>
        ))}
    </section>
  )
}

/** Everything the client wrote, for their coach: what is new first, then the rest with the replies. */
export function ClientComments({ clientId }: { clientId: string }) {
  const { t } = useTranslation()
  const fresh = useQuery(api.comments.fresh, { clientId })
  const count = useQuery(api.comments.earlierCount, { clientId })
  return (
    <>
      <NewComments clientId={clientId} />
      <EarlierComments clientId={clientId} count={count ?? 0} />
      {fresh?.length === 0 && count === 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="text-2xl font-bold md:text-3xl">{t('comments.title')}</h2>
          <p className="text-lg">{t('comments.none')}</p>
        </section>
      )}
    </>
  )
}

/** How many earlier comments come at a time. */
const EARLIER_AT_ONCE = 10

/** What the coach has answered or marked as read, newest first. They can still change their replies. */
function EarlierComments({ clientId, count }: { clientId: string; count: number }) {
  const { t } = useTranslation()
  const { results, status, loadMore } = usePaginatedQuery(
    api.comments.earlier,
    { clientId },
    { initialNumItems: EARLIER_AT_ONCE },
  )
  const [changed, setChanged] = useState<Id<'comments'> | null>(null)
  // Those shown may all be gone while there are older ones to load.
  if (status === 'LoadingFirstPage' || (results.length === 0 && status === 'Exhausted')) return null
  // None is known to be left once as many are shown as are counted.
  const left = Math.min(count, MAX_REMARKS_COUNTED) - results.length

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-2xl font-bold md:text-3xl">{t('comments.earlier')}</h2>
      <ul className="flex max-w-3xl flex-col gap-5">
        {results.map(({ training, exercise, replies, canChange, ...comment }) => (
          <li key={comment.id} className="flex flex-col gap-2">
            <Subject training={training} exercise={exercise} />
            <MessageText message={comment} />
            {replies.length > 0 && (
              <ul aria-label={t('comments.replies')} className="flex flex-col gap-2 pl-6 md:pl-10">
                {replies.map((reply) => (
                  <li key={reply.id}>
                    {changed === reply.id ? (
                      <ChangeForm
                        message={reply}
                        label={t('comments.yourReply')}
                        warning={t('comments.removeWarning')}
                        onDone={() => setChanged((now) => (now === reply.id ? null : now))}
                      />
                    ) : (
                      <MessageText message={reply} onChange={canChange ? () => setChanged(reply.id) : undefined} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {status !== 'Exhausted' && (
        <Button
          look="quiet"
          className="md:self-start"
          disabled={status !== 'CanLoadMore'}
          onClick={() => loadMore(EARLIER_AT_ONCE)}
        >
          {left > 0 ? t('comments.moreLeft', { number: remarkCount(count, left) }) : t('comments.more')}
        </Button>
      )}
    </section>
  )
}

/** What a comment is about: the training, and the exercise if it was about one. General ones have neither. */
export function Subject({ training, exercise }: { training: string | null; exercise: string | null }) {
  const { t } = useTranslation()
  if (training === null) return <p className="font-semibold">{t('remarks.kinds.general')}</p>
  return <p className="font-semibold wrap-anywhere">{exercise ? `${training}, ${exercise}` : training}</p>
}

/**
 * What the client wrote that the coach hasn't answered or marked as read, from anywhere in their
 * trainings. Nothing when there is none. One being answered stays until the form is closed, also when
 * the client settles it meanwhile.
 */
export function NewComments({ clientId }: { clientId: string }) {
  const { t } = useTranslation()
  const fresh = useQuery(api.comments.fresh, { clientId })
  const reply = useMutation(api.comments.reply)
  const markRead = useMutation(api.comments.markRead)
  const [replyTo, setReplyTo] = useState<Id<'comments'> | null>(null)
  const { list, rest, leave } = useFocusAfterLeaving<HTMLParagraphElement>()
  const [hadSome, setHadSome] = useState(false)
  const { save: read, state } = useSaving((id: Id<'comments'>) => leave(id, () => markRead({ id })))
  const open = useOpenItem(fresh ?? [], replyTo)
  if (!fresh) return null
  const comments = withOpen(fresh, open, 'oldest')
  if (comments.length > 0 && !hadSome) setHadSome(true)
  if (comments.length === 0) {
    // For the focus of the last one's button, and a screen reader.
    return hadSome && (
      <p ref={rest} tabIndex={-1} className="sr-only">
        {t('comments.noneNew')}
      </p>
    )
  }

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-2xl font-bold md:text-3xl">{t('comments.new')}</h2>
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <ul ref={list} className="flex max-w-3xl flex-col gap-3">
        {comments.map(({ id, training, exercise, canReply, ...comment }) => (
          <li key={id} data-id={id} tabIndex={-1} className="flex flex-col gap-3 outline-none">
            <Subject training={training} exercise={exercise} />
            <MessageText message={{ ...comment, isMine: false }}>
              {canReply && <TextButton onClick={() => setReplyTo(id)}>{t('comments.reply')}</TextButton>}
              {replyTo !== id && <TextButton onClick={() => void read(id)}>{t('comments.markRead')}</TextButton>}
            </MessageText>
            {replyTo === id && (
              <CommentForm
                label={t('comments.yourReply')}
                onSave={(text) => leave(id, () => reply({ to: id, text }))}
                onDone={() => setReplyTo(null)}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** One message in its box. `children` are what can be done with it, besides `onChange` for one's own. */
export function MessageText({
  message,
  isUrgent = false,
  onChange,
  children,
}: {
  message: Pick<Message, 'authorName' | 'isMine' | 'text' | 'at'> & { isAuthorGone?: boolean }
  /** Yellow: it waits for whoever is looking. */
  isUrgent?: boolean
  onChange?: () => void
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const { isMine, text, at } = message
  return (
    <div className={`flex flex-col gap-1 rounded-2xl px-4 py-3 ${isUrgent ? 'border-3 border-ink bg-signal' : isMine ? 'bg-panel' : 'bg-quiet'}`}>
      <p className="flex flex-wrap items-baseline gap-x-3">
        <strong className="wrap-anywhere">{isMine ? t('comments.you') : authorName(t, message.authorName, message.isAuthorGone)}</strong>
        <time dateTime={new Date(at).toISOString()} className="text-sm">
          {formatMoment(at, currentLanguage())}
        </time>
      </p>
      <p className="text-lg whitespace-pre-wrap wrap-anywhere">{text}</p>
      {((isMine && onChange) || children) && (
        <div className="flex flex-wrap gap-x-4">
          {children}
          {isMine && onChange && <TextButton onClick={onChange}>{t('comments.change')}</TextButton>}
        </div>
      )}
    </div>
  )
}

export function TextButton({
  icon: Icon,
  onClick,
  children,
}: {
  icon?: ComponentType<{ className?: string }>
  onClick: MouseEventHandler<HTMLButtonElement>
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-11 cursor-pointer rounded-lg font-semibold underline-offset-4 focus-visible:outline-3 focus-visible:outline-action ${Icon ? 'flex items-center gap-1.5' : 'underline'}`}
    >
      {Icon && <Icon aria-hidden className="size-5 flex-none" />}
      {Icon ? <span className="underline underline-offset-4">{children}</span> : children}
    </button>
  )
}

/**
 * Changes or deletes one's own message. `onDone` closes this form and no other: a deleted message may
 * leave the list, along with the form, before the answer comes.
 */
export function ChangeForm({
  message: { id, text },
  label,
  warning,
  onDone,
}: {
  message: Message
  label: string
  warning: string
  onDone: () => void
}) {
  const { t } = useTranslation()
  const update = useMutation(api.comments.update)
  const remove = useMutation(api.comments.remove)
  return (
    <div className="flex flex-col gap-4">
      <CommentForm label={label} initial={text} onSave={(text) => update({ id, text })} onDone={onDone} />
      <Remove
        label={t('comments.remove')}
        warning={warning}
        onRemove={async () => {
          await remove({ id })
          onDone()
        }}
      />
    </div>
  )
}

export function CommentForm({
  label,
  initial = '',
  onSave,
  onDone,
}: {
  label: string
  initial?: string
  onSave: (text: string) => Promise<unknown>
  onDone: () => void
}) {
  const [text, setText] = useState(initial)
  useUnsaved(text !== initial)
  const close = useWhileHere(onDone)
  const { save, state } = useSaving(async () => {
    await onSave(text)
    close()
  })
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (text.trim()) void save()
      }}
    >
      <label className="flex flex-col gap-2 font-semibold md:text-xl">
        {label}
        <textarea
          rows={3}
          required
          autoFocus
          maxLength={MAX_COMMENT}
          // What would be typed meanwhile would be lost; `disabled` would lose the focus.
          readOnly={state === 'saving'}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className={`${INPUT} py-3 font-normal`}
        />
      </label>
      <SaveButtons state={state} onCancel={onDone} />
    </form>
  )
}
