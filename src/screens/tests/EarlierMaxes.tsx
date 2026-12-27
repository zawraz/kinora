import { useMutation, usePaginatedQuery, useQuery } from 'convex/react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { areSameMaxes, isMax, type LiftId, type Max } from '../../../convex/model/maxes'
import { Barbell } from '../../components/Barbell'
import { Field } from '../../components/Field'
import { MaxChange } from '../../components/MaxChange'
import { Sheet } from '../../components/Sheet'
import { TrendChart } from '../../components/TrendChart'
import { currentLanguage } from '../../i18n'
import { formatPastDay, formatShortPastDay } from '../../lib/dates'
import { ENTRIES_AT_FIRST } from '../../lib/entries'
import { canEnter, listMaxes, MAX_LIMITS, MAX_SCALE, maxesProblem, maxGraph, type Lift, type Maxes } from '../../lib/maxes'
import { nameOf } from '../../lib/progress'
import { useKept } from '../../lib/useKept'
import { useToday } from '../../lib/useToday'
import { weightText } from '../../lib/weights'
import { EntryList } from '../client/EntryList'
import { EntrySheet } from '../client/EntrySheet'

type Result = { date: string; maxes: Max[] }

/** Every result of the max lifts: a graph for each exercise, also those off the list by now, and the days to correct them in. */
export function EarlierMaxes({ clientId, maxes, onClose }: { clientId: Id<'users'>; maxes: Maxes; onClose: () => void }) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const paged = usePaginatedQuery(api.maxes.entries, { clientId }, { initialNumItems: ENTRIES_AT_FIRST })
  const update = useMutation(api.maxes.update)
  const remove = useMutation(api.maxes.remove)
  const lifts = [...maxes.exercises, ...maxes.others]
  return (
    <Sheet title={t('maxes.name')} onClose={onClose}>
      <div className="grid gap-4 empty:hidden md:grid-cols-2 md:gap-6">
        {lifts.map((lift) => (
          <Graph key={lift.id} lift={lift} points={maxes.points} />
        ))}
      </div>
      <EntryList
        title={t('tests.earlier')}
        isWide
        paged={paged}
        textOf={({ date, maxes }) => ({ title: formatPastDay(date, now, language), about: t('maxes.count', { count: maxes.length }) })}
        remove={(id) => remove({ id })}
        sheetOf={(entry, { onSave, ...actions }) => (
          <MaxesSheet
            key={entry.id}
            clientId={clientId}
            entry={entry}
            exercises={maxes.exercises}
            others={maxes.others}
            onSave={(changes, seen) =>
              onSave(async () => {
                await update({ id: entry.id, ...changes, seen })
                return t('sizes.saved', { date: formatPastDay(changes.date ?? seen.date, now, language) })
              })
            }
            {...actions}
          />
        )}
      />
    </Sheet>
  )
}

/** How the max of one exercise has changed; nothing when it was never tested. */
function Graph({ lift, points: all }: { lift: Lift; points: Maxes['points'] }) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const titleId = useId()
  const { points, levels } = maxGraph(all, lift.id, language)
  const [first, last] = [points[0], points.at(-1)]
  if (!first || !last) return null
  const name = nameOf(lift, t)
  const dayOf = (day: string) => formatPastDay(day, now, language)
  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-2 border-2 border-ink p-4">
      <h3 id={titleId} className="text-lg leading-snug font-extrabold wrap-anywhere">
        {name}
      </h3>
      <p className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex items-center gap-2 text-2xl font-semibold">
          <Barbell className="size-6 flex-none" />
          {weightText(last.value, language)}
        </span>{' '}
        <MaxChange kg={last.value} before={points.at(-2)?.value} />
      </p>
      <TrendChart
        label={
          points.length === 1
            ? t('tests.graphOfOne', { what: name, day: dayOf(last.day), value: weightText(last.value, language) })
            : t('tests.graph', {
                what: name,
                from: dayOf(first.day),
                to: dayOf(last.day),
                first: weightText(first.value, language),
                last: weightText(last.value, language),
                number: points.length,
              })
        }
        points={points}
        levels={levels}
        from={formatShortPastDay(first.day, now, language)}
        to={formatShortPastDay(last.day, now, language)}
      />
    </section>
  )
}

/**
 * The form for correcting the maxes of a day: a field for each exercise it has or could have, empty for
 * those that weren't tested. What was typed in stays when the entry changes elsewhere, and the rest follows it.
 */
function MaxesSheet({
  clientId,
  entry,
  exercises,
  others,
  onSave,
  onRemove,
  onClose,
}: {
  clientId: Id<'users'>
  /** As it is in the list. */
  entry: Result & { id: Id<'maxResults'> }
  /** Those on the coach's list, which can be added to the day. */
  exercises: Lift[]
  /** Those off it that have results. */
  others: Lift[]
  /** Gets only what was changed here, and the entry as it was `seen` when that was saved. */
  onSave: (changes: Partial<Result>, seen: Result) => Promise<unknown>
  onRemove: () => Promise<unknown>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const [original] = useState(entry)
  const [othersAtFirst] = useState(others)
  // It may be off the part of the list that is loaded, once it has moved to another day.
  const stored = useQuery(api.maxes.byId, { id: entry.id })
  // Null once it is deleted, when what was seen last stays; undefined only while it is loading.
  const found = useKept(stored ?? undefined) ?? entry
  const seen = { date: found.date, maxes: found.maxes }
  const [chosen, setChosen] = useState<string | null>(null)
  const date = chosen ?? seen.date
  /** What was typed in, also when it is nothing now. */
  const [typed, setTyped] = useState<Partial<Record<LiftId, string>>>({})
  const seenOf = (id: LiftId) => seen.maxes.find(({ exercise }) => exercise === id)?.kg
  const textOf = (id: LiftId) => typed[id] ?? seenOf(id)?.toString() ?? ''
  // Once the entry is deleted elsewhere, an exercise only it had is no longer among the others.
  const lifts = [...exercises, ...others]
  const known = [...lifts, ...othersAtFirst.filter(({ id }) => !lifts.some((lift) => lift.id === id))]
  const isOnList = ({ id }: Lift) => exercises.some((exercise) => exercise.id === id)
  const fields = known.filter((lift) => seenOf(lift.id) !== undefined || (isOnList(lift) && canEnter(lift)))
  const maxes = fields.flatMap(({ id }) => (textOf(id) === '' ? [] : [{ exercise: id, kg: Number(textOf(id)) }]))
  const onDay = useQuery(api.maxes.onDay, date === '' ? 'skip' : { clientId, date })
  const taken = onDay && onDay.id !== entry.id ? onDay : null
  const isChanged = seen.date !== original.date || !areSameMaxes(seen.maxes, original.maxes)
  const listed = (maxes: Max[]) => `${listMaxes(maxes, known, t, language)} (kg)`

  return (
    <EntrySheet
      title={t('tests.changeTitle')}
      date={date}
      latest={seen.date}
      onDate={setChosen}
      takenNote={taken && t('tests.taken', { result: listed(taken.maxes) })}
      refusal={maxes.length === 0 ? t('maxes.nothingToSave') : maxes.every(({ kg }) => isMax(kg)) ? null : t('maxes.invalid', MAX_LIMITS)}
      changedNote={isChanged ? t('tests.changed', { result: listed(seen.maxes), date: formatPastDay(seen.date, now, language) }) : null}
      isGone={stored === null}
      problemOf={(error) => maxesProblem(error, t)}
      onSave={() => onSave({ ...(date !== seen.date && { date }), ...(!areSameMaxes(maxes, seen.maxes) && { maxes }) }, seen)}
      onRemove={onRemove}
      onClose={onClose}
    >
      <div className="grid items-end gap-4 md:grid-cols-2">
        {fields.map((lift) => (
          <Field
            key={lift.id}
            label={nameOf(lift, t)}
            unit="kg"
            type="number"
            min={MAX_LIMITS.min}
            max={MAX_LIMITS.max}
            step={MAX_SCALE.step}
            value={textOf(lift.id)}
            onChange={(event) => setTyped({ ...typed, [lift.id]: event.target.value })}
          />
        ))}
      </div>
      <p>{t('maxes.leaveEmpty')}</p>
    </EntrySheet>
  )
}
