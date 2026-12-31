import { useMutation, useQuery } from 'convex/react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { MAX_WEIGHT, MIN_WEIGHT } from '../../../convex/model/weights'
import { Alert } from '../../components/Alert'
import { Block } from '../../components/Block'
import { Button } from '../../components/Button'
import { Moving } from '../../components/Moving'
import { Ruler } from '../../components/Ruler'
import { currentLanguage } from '../../i18n'
import { formatPastDay } from '../../lib/dates'
import { useKept } from '../../lib/useKept'
import { useRulerStart } from '../../lib/useRulerStart'
import { useSaving } from '../../lib/useSaving'
import { useToday } from '../../lib/useToday'
import { WEIGHT_REST, WEIGHT_SCALE, weightProblem, weightText } from '../../lib/weights'
import { DateField } from './DateField'
import { EntrySheet } from './EntrySheet'

/** What someone enters: a day and a weight in kilograms. */
type WeightFields = { date: string; kg: number }

/** What was set in the form for a new weight and isn't saved yet. */
export type WeightDraft = {
  /** Null when the field was emptied; none while the ruler wasn't touched. */
  kg?: number | null
  /** The day, once one is picked. */
  chosen: string | null
  /** Today when something was set first. */
  began: string
}

/** The entry a day has already, if any; undefined until it is known. */
const useEntryOn = (clientId: Id<'users'>, date: string) =>
  useQuery(api.weights.onDay, date === '' ? 'skip' : { clientId, date })

/** The ruler for a weight, from 0.1 to 0.1 kg. Without a `start` it is empty, and has to be set. */
function WeightRuler({
  start,
  last = null,
  round,
  onChange,
  onTouch,
}: {
  start: number | null
  /** Where it rests while it is empty. */
  last?: number | null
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
      rest={start ?? last ?? WEIGHT_REST}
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
  draft,
  onDraft,
  title,
  hint,
}: {
  clientId: Id<'users'>
  /** The last weight; null without any. */
  last: number | null
  /** Kept outside, so that it is still there when the form comes back; read only then. */
  draft: WeightDraft | null
  onDraft: (change: (before: WeightDraft | null) => WeightDraft | null) => void
  title: string
  /** A line above "Save". */
  hint: string
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const [chosen, setChosen] = useState(draft?.chosen ?? null)
  const date = chosen ?? now
  const { value: kg, isTouched, ruler } = useRulerStart(last, draft?.kg)
  const [day, setDay] = useState(draft?.began ?? now)
  /** Whether the date has moved on to a new day under a weight that was set. */
  const [hasMoved, setHasMoved] = useState(false)
  if (day !== now) {
    setDay(now)
    if (chosen === null && isTouched) setHasMoved(true)
  }
  useEffect(() => {
    if (!isTouched && chosen === null) return
    onDraft((before) => ({ ...(isTouched && { kg }), chosen, began: before?.began ?? now }))
  }, [kg, isTouched, chosen]) // eslint-disable-line react-hooks/exhaustive-deps

  /** The day that was saved last, or tried to be. */
  const [tried, setTried] = useState(date)
  const [saved, setSaved] = useState<WeightFields | null>(null)
  const taken = useEntryOn(clientId, date)
  const create = useMutation(api.weights.save)
  const { save, state, problem, forget } = useSaving(
    async (entry: WeightFields) => {
      await create({ clientId, ...entry, seen: taken ? { id: taken.id, kg: taken.kg } : null })
      setSaved(entry)
      // Unless something else was set meanwhile.
      onDraft((before) => (before?.chosen === chosen && (before.kg === undefined || before.kg === entry.kg) ? null : before))
    },
    (error) => weightProblem(error, t, language),
  )
  const failure = problem ?? (state === 'failed' ? t('client.failed') : null)

  // Until something else is set here, or that entry is changed or deleted in the list.
  const isSaved = saved !== null && saved.date === date && saved.kg === taken?.kg && saved.kg === kg

  return (
    <Block title={title}>
      <Moving
        as="form"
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
              hasMoved && t('measurements.newDay', { date: formatPastDay(date, now, language) }),
              taken && !isSaved && t('weights.replaces', { weight: weightText(taken.kg, language) }),
            ]
              .filter(Boolean)
              .join(' ') || null
          }
        />
        <WeightRuler {...ruler} last={last} />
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
      </Moving>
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
  onRemove: () => Promise<boolean>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const today = useToday()
  const [original] = useState(entry)
  // It may be off the part of the list that is loaded, once it has moved to another day.
  const stored = useQuery(api.weights.byId, { id: entry.id })
  // Null once it is deleted, when what was seen last stays; undefined only while it is loading.
  const found = useKept(stored ?? undefined) ?? entry
  const seen = { date: found.date, kg: found.kg }
  const [chosen, setChosen] = useState<string | null>(null)
  const date = chosen ?? seen.date
  const { value: kg, isTouched, ruler } = useRulerStart(seen.kg)
  const onDay = useEntryOn(clientId, date)
  const taken = onDay && onDay.id !== entry.id ? onDay : null
  const isChanged = seen.date !== original.date || seen.kg !== original.kg

  return (
    <EntrySheet
      title={t('weights.changeTitle')}
      date={date}
      latest={seen.date}
      onDate={setChosen}
      takenNote={taken && t('weights.taken', { weight: weightText(taken.kg, language) })}
      changedNote={
        isChanged
          ? t('weights.changed', { weight: weightText(seen.kg, language), date: formatPastDay(seen.date, today, language) })
          : null
      }
      isGone={stored === null}
      problemOf={(error) => weightProblem(error, t, language, true)}
      refusal={kg === null ? t('weights.wrongWeight', { min: MIN_WEIGHT, max: MAX_WEIGHT }) : null}
      onSave={() =>
        onSave({ ...(date !== seen.date && { date }), ...(isTouched && kg !== null && kg !== seen.kg && { kg }) }, seen)
      }
      onRemove={onRemove}
      onClose={onClose}
    >
      <div className="max-w-md">
        <WeightRuler {...ruler} />
      </div>
    </EntrySheet>
  )
}
