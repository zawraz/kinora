import { useMutation, useQuery } from 'convex/react'
import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { EARLIEST_DATE } from '../../../convex/model/dates'
import { Alert } from '../../components/Alert'
import { Block } from '../../components/Block'
import { Button } from '../../components/Button'
import { Field } from '../../components/Field'
import { Remove } from '../../components/Remove'
import { Ruler } from '../../components/Ruler'
import { SaveButtons } from '../../components/SaveButtons'
import { Sheet } from '../../components/Sheet'
import { currentLanguage } from '../../i18n'
import { formatPastDay } from '../../lib/dates'
import { useRulerStart } from '../../lib/useRulerStart'
import { useSaving } from '../../lib/useSaving'
import { useToday } from '../../lib/useToday'
import { useWhileHere } from '../../lib/useWhileHere'
import { WEIGHT_REST, WEIGHT_SCALE, weightProblem, weightText } from '../../lib/weights'

/** What someone enters: a day and a weight in kilograms. */
type WeightFields = { date: string; kg: number }

/** The entry a day has already, if any; undefined until it is known. */
const useEntryOn = (clientId: Id<'users'>, date: string) =>
  useQuery(api.weights.onDay, date === '' ? 'skip' : { clientId, date })

/** The day, with what there is to say about it, such as that it is taken. */
function DateField({
  date,
  latest,
  onChange,
  note,
  startsHere = false,
}: {
  date: string
  /** The last day that can be chosen, when it is after today. */
  latest?: string
  onChange: (date: string) => void
  note: ReactNode
  /** Whether the keyboard focus starts here, in a sheet. */
  startsHere?: boolean
}) {
  const { t } = useTranslation()
  const now = useToday()
  const id = useId()
  return (
    <div className="flex flex-col">
      <Field
        label={t('weights.date')}
        type="date"
        value={date}
        min={EARLIEST_DATE}
        max={latest !== undefined && latest > now ? latest : now}
        onChange={(event) => onChange(event.target.value)}
        required
        aria-describedby={id}
        className="md:max-w-xs"
        data-autofocus={startsHere || undefined}
      />
      {/* Always there, so that a screen reader says what comes. */}
      <p id={id} role="status" className={note ? 'pt-2 font-semibold' : ''}>
        {note}
      </p>
    </div>
  )
}

/** The ruler for a weight, from 0.1 to 0.1 kg. Without a `start` it is empty, and has to be set. */
function WeightRuler({
  start,
  round,
  onChange,
  onTouch,
}: {
  start: number | null
  round: number
  onChange: (kg: number | null) => void
  onTouch: () => void
}) {
  const { t } = useTranslation()
  const label = t('weights.weight')
  return (
    <Ruler
      name="weight"
      label={label}
      unit="kg"
      rulerLabel={t('workout.ruler', { what: label })}
      scale={WEIGHT_SCALE}
      precision={WEIGHT_SCALE.step}
      start={start ?? undefined}
      round={round}
      rest={start ?? WEIGHT_REST}
      onChange={onChange}
      onTouch={onTouch}
    />
  )
}

/**
 * The weight of a day, which is today until one is picked, also after midnight. The ruler starts at the last weight,
 * and follows it until it is touched. The form stays as it is after saving, for the next day.
 */
export function WeightForm({
  clientId,
  last,
  title,
  hint,
}: {
  clientId: Id<'users'>
  /** The last weight; null without any. */
  last: number | null
  title: string
  /** A line above "Save". */
  hint: string
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const [chosen, setChosen] = useState<string | null>(null)
  const date = chosen ?? now
  const { value: kg, isTouched, ruler } = useRulerStart(last)
  const [day, setDay] = useState(now)
  /** Whether the date has moved on to a new day under a weight that was set. */
  const [hasMoved, setHasMoved] = useState(false)
  if (day !== now) {
    setDay(now)
    if (chosen === null && isTouched) setHasMoved(true)
  }
  /** The day that was saved last, or tried to be. */
  const [tried, setTried] = useState(date)
  const [saved, setSaved] = useState<WeightFields | null>(null)
  const taken = useEntryOn(clientId, date)
  const create = useMutation(api.weights.save)
  const { save, state, problem, forget } = useSaving(
    async (entry: WeightFields) => {
      await create({ clientId, ...entry, seen: taken ? { id: taken.id, kg: taken.kg } : null })
      setSaved(entry)
    },
    (error) => weightProblem(error, t, language),
  )
  const failure = problem ?? (state === 'failed' ? t('client.failed') : null)

  // Until something else is set here, or that entry is changed or deleted in the list.
  const isSaved = saved !== null && saved.date === date && saved.kg === taken?.kg && saved.kg === kg

  return (
    <Block title={title}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          // The button is not disabled meanwhile, which would lose the keyboard focus.
          if (kg === null || state === 'saving') return
          setSaved(null)
          setHasMoved(false)
          setTried(date)
          void save({ date, kg })
        }}
        className="flex flex-col gap-4"
      >
        <DateField
          date={date}
          onChange={(day) => {
            setChosen(day)
            setHasMoved(false)
            forget()
          }}
          note={
            [
              hasMoved && t('weights.newDay', { date: formatPastDay(date, now, language) }),
              taken && !isSaved && t('weights.replaces', { weight: weightText(taken.kg, language) }),
            ]
              .filter(Boolean)
              .join(' ') || null
          }
        />
        <WeightRuler {...ruler} />
        <p>{hint}</p>
        {/* It may come when another day is shown already. */}
        {failure && <Alert>{tried === date ? failure : `${formatPastDay(tried, now, language)}: ${failure}`}</Alert>}
        <Button type="submit" look="action" aria-disabled={state === 'saving'} className="aria-disabled:opacity-60">
          {t('client.save')}
        </Button>
        <p role="status" className={isSaved ? 'font-semibold' : 'sr-only'}>
          {isSaved &&
            t('weights.saved', { weight: weightText(saved.kg, language), date: formatPastDay(saved.date, now, language) })}
        </p>
      </form>
    </Block>
  )
}

/**
 * The form for correcting an entry, which can also be deleted there. When the entry changes elsewhere
 * meanwhile, the form says so; what was set in it stays, and the rest follows the entry.
 */
export function WeightSheet({
  clientId,
  entry,
  onSave,
  onRemove,
  onClose,
}: {
  clientId: Id<'users'>
  /** As it is in the list. */
  entry: WeightFields & { id: Id<'weights'> }
  /** Gets only what was changed here, and the entry as it was `seen` when that was saved. */
  onSave: (changes: Partial<WeightFields>, seen: WeightFields) => Promise<unknown>
  onRemove: () => Promise<unknown>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const today = useToday()
  const [original] = useState(entry)
  // It may be off the part of the list that is loaded, once it has moved to another day.
  const found = useQuery(api.weights.byId, { id: entry.id }) ?? entry
  const seen = { date: found.date, kg: found.kg }
  const [chosen, setChosen] = useState<string | null>(null)
  const date = chosen ?? seen.date
  const { value: kg, isTouched, ruler } = useRulerStart(seen.kg)
  /** Whether it was tried to move it to a day that is taken. */
  const [isRefused, setIsRefused] = useState(false)
  const onDay = useEntryOn(clientId, date)
  const taken = onDay && onDay.id !== entry.id ? onDay : null
  const takenNote = taken && t('weights.taken', { weight: weightText(taken.kg, language) })
  const close = useWhileHere(onClose)
  const { save, state, problem, forget } = useSaving(
    async (kg: number) => {
      await onSave({ ...(date !== seen.date && { date }), ...(isTouched && kg !== seen.kg && { kg }) }, seen)
      close()
    },
    (error) => weightProblem(error, t, language, true),
  )
  const failure = isRefused && takenNote ? takenNote : problem
  // While it is being saved, the change is the one made here.
  const isChanged = state !== 'saving' && (seen.date !== original.date || seen.kg !== original.kg)

  return (
    <Sheet title={t('weights.changeTitle')} keepOpen onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          setIsRefused(taken !== null)
          if (kg !== null && !taken) void save(kg)
        }}
        className="flex flex-col gap-6"
      >
        {/* What would be changed while it is being saved would be lost once it is. */}
        <div inert={state === 'saving'} className="flex min-w-0 flex-col gap-6">
          <DateField
            date={date}
            latest={seen.date}
            onChange={(day) => {
              setChosen(day)
              setIsRefused(false)
              forget()
            }}
            note={failure !== takenNote && takenNote}
            startsHere
          />
          <div className="max-w-md">
            <WeightRuler {...ruler} />
          </div>
        </div>
        {isChanged && (
          <Alert>
            {t('weights.changed', { weight: weightText(seen.kg, language), date: formatPastDay(seen.date, today, language) })}
          </Alert>
        )}
        {failure && <Alert>{failure}</Alert>}
        <SaveButtons state={state} onCancel={onClose} />
      </form>
      <div className="flex flex-col border-t-2 border-ink pt-6">
        <Remove
          label={t('weights.remove')}
          warning={t('weights.removeWarning')}
          onRemove={async () => {
            await onRemove()
            close()
          }}
        />
      </div>
    </Sheet>
  )
}
