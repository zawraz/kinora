import { useMutation } from 'convex/react'
import { X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { EARLIEST_DATE } from '../../../convex/model/dates'
import { MAX_AMOUNT, MAX_KG, MAX_LEVEL, MAX_SETS, MIN_LEVEL, type Load } from '../../../convex/model/trainings'
import { Button } from '../../components/Button'
import { Field, WithUnit } from '../../components/Field'
import { Moving } from '../../components/Moving'
import { RemoveInSheet } from '../../components/RemoveInSheet'
import { SaveButtons } from '../../components/SaveButtons'
import { currentLanguage } from '../../i18n'
import { today } from '../../lib/dates'
import { formatRating, hasEffort, RATINGS, SCALE_NAMES, useEffortScale } from '../../lib/effort'
import type { Exercise, Result } from '../../lib/progress'
import { QUANTITY_ICONS } from '../../lib/quantityIcons'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'
import { INPUT } from '../../components/classes'

/** On a phone the numbers need the room, such as for "102.5" next to "kg", so there are no arrows in them. */
const NUMBER = `${INPUT} px-2! max-[24rem]:px-1.5! max-[22rem]:px-1! sm:px-4! max-sm:[appearance:textfield] max-sm:[&::-webkit-inner-spin-button]:appearance-none`

/** A set as typed. */
type Row = { key: number; amount: string; kg: string; level: string; rir?: number }

const toRow = ({ amount, kg, level, rir }: Result['sets'][number], key: number): Row => ({
  key,
  amount: String(amount),
  kg: kg === null ? '' : String(kg),
  level: level === undefined ? '' : String(level),
  rir,
})

/** Adds a result, starting from the latest one's numbers, or changes the given one. */
export function ResultForm({ exercise, result, onDone }: { exercise: Exercise; result?: Result; onDone: () => void }) {
  const { t } = useTranslation()
  const [date, setDate] = useState(result?.date ?? today())
  // An earlier result goes by what it was done against, which the coach may have changed since.
  const [load] = useState<Load>(() => {
    if (result?.sets.some(({ level }) => level !== undefined)) return 'level'
    return result?.sets.some(({ kg }) => kg !== null) ? 'kg' : (exercise.load ?? 'kg')
  })
  const [rows, setRows] = useState<Row[]>(() => {
    const start = result ?? exercise.results.at(-1)
    return start
      ? // How hard those sets were says nothing about the new ones.
        start.sets.map((set, key) =>
          toRow(result ? set : { ...set, rir: undefined, kg: load === 'kg' ? set.kg : null, level: load === 'level' ? set.level : undefined }, key),
        )
      : Array.from({ length: exercise.sets }, (_, key) => ({ key, amount: '', kg: '', level: '' }))
  })
  const create = useMutation(api.results.create)
  const update = useMutation(api.results.update)
  const remove = useMutation(api.results.remove)
  const close = useWhileHere(onDone)
  const { save, state } = useSaving(async () => {
    const sets = rows.map(({ amount, kg, level, rir }) => ({
      amount: Number(amount),
      kg: kg === '' ? null : Number(kg),
      rir: rir ?? null,
      ...(load === 'level' && { level: level === '' ? null : Number(level) }),
    }))
    await (result ? update({ id: result.id, date, sets }) : create({ exerciseId: exercise.id, date, sets }))
    close()
  })

  const change = (key: number, part: Partial<Row>) =>
    setRows(rows.map((row) => (row.key === key ? { ...row, ...part } : row)))
  /** One more set, like the last one but not rated yet. */
  const addRow = () => setRows([...rows, { ...rows.at(-1)!, rir: undefined, key: Math.max(...rows.map(({ key }) => key)) + 1 }])
  const Amount = QUANTITY_ICONS[exercise.measure]
  const LoadIcon = load === 'none' ? null : QUANTITY_ICONS[load]
  const scale = useEffortScale()
  const isRated = hasEffort(exercise.measure, scale)
  const amountLabel = t(`client.quantities.${exercise.measure}`)

  return (
    <>
      <Moving
        as="form"
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <h3 className="text-xl font-bold md:text-2xl">{t(result ? 'client.changeResult' : 'client.newResult')}</h3>
        {/* What would be changed while it is being saved would be lost once it is. */}
        <Moving inert={state === 'saving'} className="flex min-w-0 flex-col gap-6">
          <Field
            label={t('client.date')}
            type="date"
            value={date}
            min={result && result.date < EARLIEST_DATE ? result.date : EARLIEST_DATE}
            max={today()}
            onChange={(event) => setDate(event.target.value)}
            required
            className="md:max-w-xs"
          />
          <Moving className={`grid max-w-xl gap-x-2 gap-y-2 max-[22rem]:gap-x-1.5 sm:gap-x-3 ${load === 'none' ? (isRated ? 'grid-cols-[auto_minmax(0,1fr)_3.75rem_auto] sm:grid-cols-[auto_minmax(0,1fr)_5.5rem_auto]' : 'grid-cols-[auto_minmax(0,1fr)_auto]') : isRated ? 'grid-cols-[auto_minmax(0,1fr)_minmax(0,2fr)_3.75rem_auto] max-[21rem]:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.4fr)_3.75rem_auto] sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.4fr)_5.5rem_auto]' : 'grid-cols-[auto_minmax(0,1fr)_minmax(0,1.5fr)_auto]'}`}>
            <div aria-hidden className="col-span-full grid grid-cols-subgrid items-end">
              <Amount className="col-start-2 size-5 md:size-6" />
              {LoadIcon && (
                <span className="flex items-center gap-1">
                  <LoadIcon className="size-5 md:size-6" />
                  {/* On the narrowest phones here instead of beside each number. */}
                  {load === 'kg' && <span className="hidden leading-5 font-semibold max-[21rem]:inline">kg</span>}
                </span>
              )}
              {isRated && <span className="leading-5 font-semibold md:text-lg md:leading-6">{SCALE_NAMES[scale]}</span>}
            </div>
            {rows.map(({ key, amount, kg, level, rir }, index) => (
              <div
                key={key}
                role="group"
                aria-label={t('client.set', { number: index + 1 })}
                className="col-span-full grid grid-cols-subgrid items-center"
              >
                <span aria-hidden className="text-lg font-semibold">
                  {index + 1}.
                </span>
                <input
                  aria-label={amountLabel}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_AMOUNT}
                  step={1}
                  required
                  value={amount}
                  onChange={(event) => change(key, { amount: event.target.value })}
                  className={NUMBER}
                />
                {/* No inputMode: phone keyboards for decimals have no minus, which assisted sets need. */}
                {load === 'kg' && (
                  <WithUnit unit="kg" unitClass="max-[21rem]:hidden">
                    <input
                      aria-label={t('client.weight')}
                      type="number"
                      min={-MAX_KG}
                      max={MAX_KG}
                      step="any"
                      placeholder="–"
                      value={kg}
                      onChange={(event) => change(key, { kg: event.target.value })}
                      className={NUMBER}
                    />
                  </WithUnit>
                )}
                {load === 'level' && (
                  <input
                    aria-label={t('client.quantities.level')}
                    type="number"
                    inputMode="numeric"
                    min={MIN_LEVEL}
                    max={MAX_LEVEL}
                    step={1}
                    placeholder="–"
                    value={level}
                    onChange={(event) => change(key, { level: event.target.value })}
                    className={NUMBER}
                  />
                )}
                {isRated && (
                  <select
                    aria-label={t(`effort.names.${scale}`)}
                    value={rir ?? ''}
                    onChange={(event) => change(key, { rir: event.target.value === '' ? undefined : Number(event.target.value) })}
                    className={`${INPUT} px-1.5! sm:px-3!`}
                  >
                    <option value="">–</option>
                    {/* One given in the other scale can be in between. */}
                    {[...new Set(rir === undefined ? RATINGS[scale] : [...RATINGS[scale], rir])]
                      .sort((a, b) => (scale === 'rir' ? a - b : b - a))
                      .map((each) => (
                        <option key={each} value={each}>
                          {formatRating(each, scale, currentLanguage())}
                        </option>
                      ))}
                  </select>
                )}
                <button
                  type="button"
                  aria-label={t('client.removeSet', { number: index + 1 })}
                  disabled={rows.length === 1}
                  onClick={() => setRows(rows.filter((row) => row.key !== key))}
                  className="flex h-12 w-8 cursor-pointer items-center justify-center rounded-2xl focus-visible:outline-3 focus-visible:outline-action disabled:invisible"
                >
                  <X aria-hidden className="size-5" />
                </button>
              </div>
            ))}
          </Moving>
          {load === 'kg' && <p>{t('client.weightHint')}</p>}
          {rows.length < MAX_SETS && (
            <Button look="quiet" className="self-start" onClick={addRow}>
              {t('client.addSet')}
            </Button>
          )}
        </Moving>
        <SaveButtons state={state} onBack={onDone} />
      </Moving>
      {result && (
        <RemoveInSheet
          label={t('client.removeResult')}
          warning={t('client.removeResultWarning')}
          onRemove={async () => {
            await remove({ id: result.id })
            close()
          }}
        />
      )}
    </>
  )
}
