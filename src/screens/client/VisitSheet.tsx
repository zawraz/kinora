import { Eye, Lock } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { EARLIEST_DATE } from '../../../convex/model/dates'
import { MAX_VISIT_TEXT, VISIT_KINDS, type VisitFields } from '../../../convex/model/visits'
import { Alert } from '../../components/Alert'
import { Choice } from '../../components/Choice'
import { INPUT } from '../../components/classes'
import { Field } from '../../components/Field'
import { ChoiceQuestion } from '../../components/Question'
import { Remove } from '../../components/Remove'
import { SaveButtons } from '../../components/SaveButtons'
import { Sheet } from '../../components/Sheet'
import { useSaving } from '../../lib/useSaving'
import { useToday } from '../../lib/useToday'
import { useWhileHere } from '../../lib/useWhileHere'
import { visitProblem } from '../../lib/visits'

/** The headline of "What was done" (`children`), with the switch that shows it to the client or hides it. */
export function DoneHeadline({
  name,
  isPublic,
  onChange,
  children,
}: {
  /** The visit's, for a screen reader, where there are several switches. */
  name?: string
  isPublic: boolean
  onChange: (isPublic: boolean) => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-2">
      {children}
      <Choice
        label={name ? t('visits.whoOf', { name }) : t('visits.who')}
        options={(['private', 'public'] as const).map((value) => ({ value, label: t(`visits.${value}`) }))}
        value={isPublic ? 'public' : 'private'}
        onChange={(value) => onChange(value === 'public')}
      />
    </div>
  )
}

/** The coach's form for a new visit, or for changing one, which can also be deleted there (`onRemove`). */
export function VisitSheet({
  visit,
  firstName,
  onSave,
  onRemove,
  onClose,
}: {
  /** As it is now: it may change while the form is open. */
  visit: VisitFields
  /** The client's, as the coach calls them. */
  firstName: string | null
  /** Gets only what was changed here, so that a change made elsewhere meanwhile stays. */
  onSave: (changes: Partial<VisitFields>) => Promise<unknown>
  onRemove?: () => Promise<unknown>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const now = useToday()
  const id = useId()
  const [changes, setChanges] = useState<Partial<VisitFields>>({})
  const change = (more: Partial<VisitFields>) => setChanges((before) => ({ ...before, ...more }))
  const { date, kind, done, next, isPublic } = { ...visit, ...changes }
  const [isMissing, setIsMissing] = useState(false)
  const close = useWhileHere(onClose)
  const { save, state, problem } = useSaving(
    async () => {
      await onSave(changes)
      close()
    },
    (error) => visitProblem(error, t),
  )
  const seenBy = isPublic ? 'visits.publicNote' : 'visits.privateNote'
  const failure = isMissing ? t('visits.empty') : problem

  return (
    <Sheet title={t(onRemove ? 'visits.changeTitle' : 'visits.add')} keepOpen onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          // `required` lets spaces through.
          const isEmpty = done.trim() === ''
          setIsMissing(isEmpty)
          if (!isEmpty) void save()
        }}
        className="flex flex-col gap-6"
      >
        {/* What would be typed while it is being saved would be lost once it is. */}
        <fieldset disabled={state === 'saving'} className="flex min-w-0 flex-col gap-6">
          <Field
            label={t('visits.date')}
            type="date"
            value={date}
            min={EARLIEST_DATE}
            max={now}
            onChange={(event) => change({ date: event.target.value })}
            required
            className="md:max-w-xs"
            data-autofocus
          />
          <ChoiceQuestion
            label={t('visits.kind')}
            options={VISIT_KINDS.map((value) => ({ value, label: t(`visits.kinds.${value}`) }))}
            value={kind}
            onChange={(kind) => change({ kind })}
            isOnWhite
          />
          <div className="flex flex-col gap-2">
            <DoneHeadline isPublic={isPublic} onChange={(isPublic) => change({ isPublic })}>
              <label htmlFor={`${id}-done`} className="font-semibold md:text-xl">
                {t('visits.done')}
              </label>
            </DoneHeadline>
            <textarea
              id={`${id}-done`}
              aria-describedby={`${id}-done-note`}
              rows={4}
              required
              maxLength={MAX_VISIT_TEXT}
              value={done}
              onChange={(event) => {
                setIsMissing(false)
                change({ done: event.target.value })
              }}
              className={`${INPUT} py-3`}
            />
            <Note id={`${id}-done-note`} icon={isPublic ? Eye : Lock}>
              {firstName ? t(seenBy, { name: firstName }) : t(`${seenBy}NoName`)}
            </Note>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor={`${id}-next`} className="font-semibold md:text-xl">
              {t('visits.forNext')}
            </label>
            <textarea
              id={`${id}-next`}
              aria-describedby={`${id}-next-note`}
              rows={2}
              maxLength={MAX_VISIT_TEXT}
              value={next}
              onChange={(event) => change({ next: event.target.value })}
              className={`${INPUT} py-3`}
            />
            <Note id={`${id}-next-note`} icon={Lock}>
              {t('visits.nextNote')}
            </Note>
          </div>
        </fieldset>
        {failure && <Alert>{failure}</Alert>}
        <SaveButtons state={state} onCancel={onClose} />
      </form>
      {onRemove && (
        <div className="flex flex-col border-t-2 border-ink pt-6">
          <Remove
            label={t('visits.remove')}
            warning={t('visits.removeWarning')}
            onRemove={async () => {
              await onRemove()
              close()
            }}
          />
        </div>
      )}
    </Sheet>
  )
}

/** Who sees what is written above. */
function Note({ id, icon: Icon, children }: { id: string; icon: typeof Lock; children: ReactNode }) {
  return (
    <p id={id} className="flex items-start gap-2">
      <Icon aria-hidden className="mt-0.5 size-5 flex-none" />
      {children}
    </p>
  )
}
