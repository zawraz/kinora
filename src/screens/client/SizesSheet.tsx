import { useQuery } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { areSameSizes, countSizes, isSize, MAX_SIZE, MEASURES, MIN_SIZE, type Measure, type Sizes } from '../../../convex/model/sizes'
import { Field } from '../../components/Field'
import { currentLanguage } from '../../i18n'
import { formatPastDay } from '../../lib/dates'
import { SIZE_SCALE, sizesProblem, sizeText } from '../../lib/sizes'
import { useKept } from '../../lib/useKept'
import { useToday } from '../../lib/useToday'
import { EntrySheet } from './EntrySheet'

type Fields = { date: string; sizes: Sizes }

/**
 * The form for correcting the measurements of a day: a field for each, empty for those that weren't
 * taken. What was typed in stays when the entry changes elsewhere, and the rest follows it.
 */
export function SizesSheet({
  clientId,
  entry,
  onSave,
  onRemove,
  onClose,
}: {
  clientId: Id<'users'>
  /** As it is in the list. */
  entry: Fields & { id: Id<'sizes'> }
  /** Gets only what was changed here, and the entry as it was `seen` when that was saved. */
  onSave: (changes: Partial<Fields>, seen: Fields) => Promise<unknown>
  onRemove: () => Promise<unknown>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const today = useToday()
  const [original] = useState(entry)
  // It may be off the part of the list that is loaded, once it has moved to another day.
  const stored = useQuery(api.sizes.byId, { id: entry.id })
  // Null once it is deleted, when what was seen last stays; undefined only while it is loading.
  const { date: seenDate, sizes: seenSizes } = useKept(stored ?? undefined) ?? entry
  const seen = { date: seenDate, sizes: seenSizes }
  const [chosen, setChosen] = useState<string | null>(null)
  const date = chosen ?? seen.date
  /** What was typed in, also when it is nothing now. */
  const [typed, setTyped] = useState<Partial<Record<Measure, string>>>({})
  const textOf = (measure: Measure) => typed[measure] ?? seen.sizes[measure]?.toFixed(1) ?? ''
  const sizes: Sizes = Object.fromEntries(
    MEASURES.filter((measure) => textOf(measure) !== '').map((measure) => [measure, Number(textOf(measure))]),
  )
  const onDay = useQuery(api.sizes.onDay, date === '' ? 'skip' : { clientId, date })
  const taken = onDay && onDay.id !== entry.id ? onDay : null

  const changes = [
    seen.date !== original.date && formatPastDay(seen.date, today, language),
    ...MEASURES.filter((measure) => seen.sizes[measure] !== original.sizes[measure]).map((measure) => {
      const cm = seen.sizes[measure]
      return t('sizes.changedSize', {
        name: t(`sizes.names.${measure}`),
        size: cm === undefined ? t('sizes.notMeasured') : sizeText(cm, language),
      })
    }),
  ].filter((change) => change !== false)

  return (
    <EntrySheet
      title={t('sizes.changeTitle')}
      date={date}
      latest={seen.date}
      onDate={setChosen}
      takenNote={taken && t('sizes.taken', { count: countSizes(taken.sizes) })}
      refusal={
        countSizes(sizes) === 0
          ? t('sizes.nothingToSave')
          : Object.values(sizes).every(isSize)
            ? null
            : t('sizes.wrongSize', { min: MIN_SIZE, max: MAX_SIZE })
      }
      changedNote={changes.length > 0 ? t('sizes.changed', { changes: changes.join(', ') }) : null}
      isGone={stored === null}
      problemOf={(error) => sizesProblem(error, t, true)}
      onSave={() => onSave({ ...(date !== seen.date && { date }), ...(!areSameSizes(sizes, seen.sizes) && { sizes }) }, seen)}
      onRemove={onRemove}
      onClose={onClose}
    >
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {MEASURES.map((measure) => (
          <Field
            key={measure}
            label={t(`sizes.names.${measure}`)}
            unit="cm"
            type="number"
            min={MIN_SIZE}
            max={MAX_SIZE}
            step={SIZE_SCALE.step}
            value={textOf(measure)}
            onChange={(event) => setTyped({ ...typed, [measure]: event.target.value })}
          />
        ))}
      </div>
      <p>{t('sizes.leaveEmpty')}</p>
    </EntrySheet>
  )
}
