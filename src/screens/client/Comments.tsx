import { useMutation, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Id } from '../../../convex/_generated/dataModel'
import { api } from '../../../convex/_generated/api'
import { MAX_COMMENT, MAX_REPLIES } from '../../../convex/model/comments'
import type { Role } from '../../../convex/model/roles'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { Remove } from '../../components/Remove'
import { SaveButtons } from '../../components/SaveButtons'
import { currentLanguage } from '../../i18n'
import { formatMoment } from '../../lib/dates'
import { useSaving } from '../../lib/useSaving'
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
  onWriting,
}: {
  trainingId: Id<'trainings'>
  exerciseId?: Id<'exercises'>
  viewer: Role
  onWriting?: (isWriting: boolean) => void
}) {
  const { t } = useTranslation()
  const threads = useQuery(api.comments.list, { trainingId, exerciseId })
  const [writing, setWriting] = useState<Writing | null>(null)
  const create = useMutation(api.comments.create)
  const reply = useMutation(api.comments.reply)
  const update = useMutation(api.comments.update)
  const remove = useMutation(api.comments.remove)
  const markRead = useMutation(api.comments.markRead)
  const write = (next: Writing | null) => {
    setWriting(next)
    onWriting?.(next !== null)
  }
  const close = () => write(null)
  const isOpen = (kind: 'reply' | 'change', id: Id<'comments'>) => writing?.kind === kind && writing.id === id

  if (!threads || (viewer === 'coach' && threads.length === 0)) return null

  const show = (message: Message, label: string, warning: string, answer?: ReactNode) =>
    isOpen('change', message.id) ? (
      <div className="flex flex-col gap-4">
        <CommentForm
          label={label}
          initial={message.text}
          onSave={(text) => update({ id: message.id, text })}
          onDone={close}
        />
        <Remove
          label={t('comments.remove')}
          warning={warning}
          onRemove={async () => {
            await remove({ id: message.id })
            close()
          }}
        />
      </div>
    ) : (
      <MessageText message={message} onChange={() => write({ kind: 'change', id: message.id })}>
        {answer}
      </MessageText>
    )

  return (
    <section className="flex max-w-3xl flex-col gap-4">
      <h3 className="text-xl font-bold md:text-2xl">{t('comments.title')}</h3>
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
                      <TextButton onClick={() => write({ kind: 'reply', id: thread.id })}>{t('comments.reply')}</TextButton>
                    )}
                    {thread.isNew && (
                      <TextButton onClick={() => void markRead({ id: thread.id })}>{t('comments.markRead')}</TextButton>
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
      {viewer === 'client' &&
        (writing?.kind === 'new' ? (
          <CommentForm
            label={t('comments.yours')}
            onSave={(text) => create({ trainingId, exerciseId, text })}
            onDone={close}
          />
        ) : (
          <Button look="quiet" className="self-start" onClick={() => write({ kind: 'new' })}>
            {t('comments.add')}
          </Button>
        ))}
    </section>
  )
}

/**
 * What the client wrote that the coach hasn't answered or marked as read, from anywhere in their
 * trainings. Nothing when there is none.
 */
export function NewComments({ clientId }: { clientId: string }) {
  const { t } = useTranslation()
  const comments = useQuery(api.comments.fresh, { clientId })
  const reply = useMutation(api.comments.reply)
  const markRead = useMutation(api.comments.markRead)
  const [replyTo, setReplyTo] = useState<Id<'comments'> | null>(null)
  const { save: read, state } = useSaving((id: Id<'comments'>) => markRead({ id }))
  if (!comments || comments.length === 0) return null

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-2xl font-bold md:text-3xl">{t('comments.new')}</h2>
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <ul className="flex max-w-3xl flex-col gap-3">
        {comments.map(({ id, training, exercise, canReply, ...comment }) => (
          <li key={id} className="flex flex-col gap-3">
            <p className="font-semibold wrap-anywhere">{exercise ? `${training}, ${exercise}` : training}</p>
            <MessageText message={{ id, ...comment, isMine: false }}>
              {canReply && <TextButton onClick={() => setReplyTo(id)}>{t('comments.reply')}</TextButton>}
              <TextButton onClick={() => void read(id)}>{t('comments.markRead')}</TextButton>
            </MessageText>
            {replyTo === id && (
              <CommentForm
                label={t('comments.yourReply')}
                onSave={(text) => reply({ to: id, text })}
                onDone={() => setReplyTo(null)}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function MessageText({ message, onChange, children }: { message: Message; onChange?: () => void; children?: ReactNode }) {
  const { t } = useTranslation()
  const { authorName, isMine, text, at } = message
  return (
    <div className={`flex flex-col gap-1 rounded-2xl px-4 py-3 ${isMine ? 'bg-panel' : 'bg-quiet'}`}>
      <p className="flex flex-wrap items-baseline gap-x-3">
        <strong className="wrap-anywhere">{isMine ? t('comments.you') : (authorName ?? t('home.noName'))}</strong>
        <time dateTime={new Date(at).toISOString()} className="text-sm">
          {formatMoment(at, currentLanguage())}
        </time>
      </p>
      <p className="text-lg whitespace-pre-wrap wrap-anywhere">{text}</p>
      {(isMine || children) && (
        <div className="flex flex-wrap gap-x-4">
          {children}
          {isMine && onChange && <TextButton onClick={onChange}>{t('comments.change')}</TextButton>}
        </div>
      )}
    </div>
  )
}

function TextButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-11 cursor-pointer rounded-lg font-semibold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-action"
    >
      {children}
    </button>
  )
}

function CommentForm({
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
  const { save, state } = useSaving(async () => {
    await onSave(text)
    onDone()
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
          value={text}
          onChange={(event) => setText(event.target.value)}
          className={`${INPUT} py-3 font-normal`}
        />
      </label>
      <SaveButtons state={state} onCancel={onDone} />
    </form>
  )
}
