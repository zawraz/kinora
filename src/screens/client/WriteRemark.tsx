import { useMutation, useQuery } from 'convex/react'
import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { MAX_COMMENT } from '../../../convex/model/comments'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { INPUT } from '../../components/classes'
import { Moving } from '../../components/Moving'
import { InlineOffer, NotificationOffer } from '../../components/NotificationOffer'
import { ChoiceQuestion } from '../../components/Question'
import { today, weekStart } from '../../lib/dates'
import { useCommentOffer } from '../../lib/notificationOffers'
import { keepInSight } from '../../lib/keepInSight'
import { nameOf } from '../../lib/progress'
import { useUnsaved } from '../../lib/unsaved'
import { useIsPhone } from '../../lib/useIsPhone'
import { useSaving } from '../../lib/useSaving'

const KINDS = ['general', 'training', 'exercise'] as const

/** What is being written: a general remark, or one about a training or an exercise of the client's plan. */
type Draft = { kind: (typeof KINDS)[number]; trainingId: string; exerciseId: string; text: string }
const EMPTY: Draft = { kind: 'general', trainingId: '', exerciseId: '', text: '' }

/** The client's form for a new remark. On a phone it is a button until it is tapped. */
export function WriteRemark({ clientId, onSent }: { clientId: Id<'users'>; onSent: () => void }) {
  const { t } = useTranslation()
  const isPhone = useIsPhone()
  const [isOpen, setIsOpen] = useState(false)
  // Once the form has folded back, the focus goes to the button it came from.
  const [wasOpen, setWasOpen] = useState(false)
  const [isSent, setIsSent] = useState(false)
  const [draft, setDraft] = useState(EMPTY)
  const change = (changes: Partial<Draft>) => setDraft((now) => ({ ...now, ...changes }))
  const { kind, text } = draft
  useUnsaved(text !== '')

  const plan = useQuery(api.trainings.ofClient, kind === 'general' ? 'skip' : { clientId, weekStart: weekStart(today()) })
  // What was chosen may have left the plan since.
  const training = plan?.trainings.find(({ id }) => id === draft.trainingId)
  const exercise = training?.exercises.find(({ id }) => id === draft.exerciseId)
  const isReady = text.trim() !== '' && (kind === 'general' || (kind === 'training' ? training : exercise) !== undefined)

  const offer = useCommentOffer()
  const create = useMutation(api.comments.create)
  const fold = () => {
    setDraft(EMPTY)
    setIsOpen(false)
    setWasOpen(true)
  }
  const { save, state } = useSaving(async () => {
    setIsSent(false)
    await create({
      text,
      ...(kind !== 'general' && { trainingId: training?.id }),
      ...(kind === 'exercise' && { exerciseId: exercise?.id }),
    })
    fold()
    setIsSent(true)
    offer.onWritten()
    onSent()
  })
  const isSending = state === 'saving'
  /** There is no training to choose, or not yet. */
  const hasNoChoice = kind !== 'general' && !plan?.trainings.length

  return (
    <Moving>
      <p role="status" className="sr-only">
        {isSent && t('remarks.sent')}
      </p>
      {/* Turning a tablet doesn't hide what is written already. */}
      {isPhone && !isOpen && !text ? (
        <Button ref={wasOpen ? focusFolded : undefined} className="flex w-full scroll-mt-[calc(var(--spacing-header)+0.5rem)] items-center justify-center gap-2" onClick={() => setIsOpen(true)}>
          <Pencil aria-hidden className="size-5" />
          {t('comments.add')}
        </Button>
      ) : (
        <Moving
          as="form"
          className="flex flex-col gap-4 slab bg-card-a p-4 md:p-5"
          onSubmit={(event) => {
            event.preventDefault()
            if (isReady && !isSending) void save()
          }}
        >
          <h2 ref={isOpen ? focusOnce : undefined} tabIndex={-1} className="text-xl font-extrabold outline-none md:text-2xl">
            {t('comments.add')}
          </h2>
          <ChoiceQuestion
            label={t('remarks.about')}
            options={KINDS.map((value) => ({ value, label: t(`remarks.kinds.${value}`) }))}
            value={kind}
            onChange={(kind) => change({ kind })}
            isOnWhite
          />
          {kind !== 'general' && plan?.trainings.length === 0 && <p>{t('remarks.noTrainings')}</p>}
          {kind !== 'general' && plan && plan.trainings.length > 0 && (
            <Select
              label={t('remarks.training')}
              value={training?.id ?? ''}
              options={plan.trainings}
              onChange={(trainingId) => change({ trainingId, exerciseId: '' })}
            />
          )}
          {kind === 'exercise' && training && (
            <Select
              label={t('remarks.exercise')}
              value={exercise?.id ?? ''}
              options={training.exercises.map((each) => ({ id: each.id, name: nameOf(each, t) }))}
              onChange={(exerciseId) => change({ exerciseId })}
            />
          )}
          <label className="flex flex-col gap-2 font-semibold md:text-xl">
            {t('remarks.yours')}
            <textarea
              rows={3}
              required
              maxLength={MAX_COMMENT}
              disabled={isSending}
              value={text}
              onChange={(event) => change({ text: event.target.value })}
              className={`${INPUT} py-3 font-normal`}
            />
          </label>
          {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
          <Button type="submit" look="action" disabled={isSending || hasNoChoice}>
            {t('remarks.send')}
          </Button>
          {isPhone && (
            <Button look="quiet" disabled={isSending} onClick={fold}>
              {t('client.cancel')}
            </Button>
          )}
        </Moving>
      )}
      <InlineOffer isOpen={offer.isOpen}>
        <div className="pt-4">
          <div className="border-3 border-ink bg-panel p-4">
            <NotificationOffer onAnswered={offer.onAnswered} />
          </div>
        </div>
      </InlineOffer>
    </Moving>
  )
}

/** For the button once the form has folded back: it comes back into sight along with that, instead of at once. */
const focusFolded = (button: HTMLElement | null) => {
  if (!button) return
  button.focus({ preventScroll: true })
  keepInSight(button, { bringBack: true })
}

/** For a form that has just opened. Out here it stays the same function, so typing doesn't call it again. */
const focusOnce = (heading: HTMLElement | null) => heading?.focus()

function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: { id: string; name: string }[]
  onChange: (id: string) => void
}) {
  const { t } = useTranslation()
  return (
    <label className="flex min-w-0 flex-col gap-2 font-semibold md:text-xl">
      {label}
      <select
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`${INPUT} cursor-pointer font-normal`}
      >
        <option value="" disabled>
          {t('own.choose')}
        </option>
        {options.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
}
