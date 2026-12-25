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
  onChange,
  note,
  startsHere = false,
}: {
  date: string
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
        max={now}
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
function WeightRuler({ start, onChange }: { start: number | null; onChange: (kg: number | null) => void }) {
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
      rest={start ?? WEIGHT_REST}
      onChange={onChange}
    />
  )
}

/**
 * The weight of a day, which is today until another one is chosen. The ruler starts at the last weight,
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
  /** Where the ruler starts. It begins again with every `round`. */
  const [{ start, round }, setStart] = useState({ start: last, round: 0 })
  const [isTouched, setIsTouched] = useState(false)
  const [kg, setKg] = useState(last)
  const [saved, setSaved] = useState<WeightFields | null>(null)
  const taken = useEntryOn(clientId, date)
  const create = useMutation(api.weights.save)
  const { save, state, problem } = useSaving(
    async (entry: WeightFields) => {
      await create({ clientId, ...entry, isReplacing: !!taken })
      setSaved(entry)
    },
    (error) => weightProblem(error, t),
  )
  if (last !== start && !isTouched) {
    setStart({ start: last, round: round + 1 })
    setKg(last)
  }

  // Until something else is set here, or that entry is changed or deleted in the list.
  const isSaved = saved !== null && saved.date === date && saved.kg === taken?.kg

  return (
    <Block title={title}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          // The button is not disabled meanwhile, which would lose the keyboard focus.
          if (kg === null || state === 'saving') return
          setSaved(null)
          void save({ date, kg })
        }}
        className="flex flex-col gap-4"
      >
        <DateField
          date={date}
          onChange={(day) => setChosen(day === now ? null : day)}
          note={taken && !isSaved && t('weights.replaces', { weight: weightText(taken.kg, language) })}
        />
        <WeightRuler
          key={round}
          start={start}
          onChange={(value) => {
            setKg(value)
            if (value !== start) setIsTouched(true)
            if (value !== saved?.kg) setSaved(null)
          }}
        />
        <p>{hint}</p>
        {problem && <Alert>{problem}</Alert>}
        {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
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

/** The form for correcting an entry, which can also be deleted there. */
export function WeightSheet({
  clientId,
  entry,
  onSave,
  onRemove,
  onClose,
}: {
  clientId: Id<'users'>
  /** As it is now: it may change while the form is open. */
  entry: WeightFields & { id: Id<'weights'> }
  /** Gets only what was changed here, so that a change made elsewhere meanwhile stays. */
  onSave: (changes: Partial<WeightFields>) => Promise<unknown>
  onRemove: () => Promise<unknown>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [original] = useState(entry)
  const [date, setDate] = useState(original.date)
  const [kg, setKg] = useState<number | null>(original.kg)
  /** Whether it was tried to move it to a day that is taken. */
  const [isRefused, setIsRefused] = useState(false)
  const onDay = useEntryOn(clientId, date)
  const taken = onDay && onDay.id !== entry.id ? onDay : null
  const takenNote = taken && t('weights.taken', { weight: weightText(taken.kg, currentLanguage()) })
  const close = useWhileHere(onClose)
  const { save, state, problem } = useSaving(
    async (kg: number) => {
      await onSave({ ...(date !== original.date && { date }), ...(kg !== original.kg && { kg }) })
      close()
    },
    (error) => weightProblem(error, t),
  )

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
            onChange={(day) => {
              setDate(day)
              setIsRefused(false)
            }}
            note={!isRefused && takenNote}
            startsHere
          />
          <div className="max-w-md">
            <WeightRuler start={original.kg} onChange={setKg} />
          </div>
        </div>
        {isRefused && takenNote ? <Alert>{takenNote}</Alert> : problem && <Alert>{problem}</Alert>}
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
