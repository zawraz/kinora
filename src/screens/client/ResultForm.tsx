import { useMutation } from 'convex/react'
import { X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { EARLIEST_DATE } from '../../../convex/model/dates'
import { MAX_AMOUNT, MAX_KG, MAX_SETS } from '../../../convex/model/trainings'
import { Button } from '../../components/Button'
import { Field, WithUnit } from '../../components/Field'
import { Remove } from '../../components/Remove'
import { SaveButtons } from '../../components/SaveButtons'
import { today } from '../../lib/dates'
import type { Exercise, Result } from '../../lib/progress'
import { QUANTITY_ICONS } from '../../lib/quantityIcons'
import { useSaving } from '../../lib/useSaving'
import { INPUT } from '../../components/classes'

/** On a narrow phone the numbers need the room, such as for "102.5" next to "kg". */
const NUMBER = `${INPUT} px-2! sm:px-4!`

/** A set as typed. */
type Row = { key: number; amount: string; kg: string }

const toRow = ({ amount, kg }: Result['sets'][number], key: number): Row => ({
  key,
  amount: String(amount),
  kg: kg === null ? '' : String(kg),
})

/** Adds a result, starting from the latest one's numbers, or changes the given one. */
export function ResultForm({ exercise, result, onDone }: { exercise: Exercise; result?: Result; onDone: () => void }) {
  const { t } = useTranslation()
  const [date, setDate] = useState(result?.date ?? today())
  const [rows, setRows] = useState<Row[]>(() => {
    const start = result ?? exercise.results.at(-1)
    return start
      ? start.sets.map(toRow)
      : Array.from({ length: exercise.sets }, (_, key) => ({ key, amount: '', kg: '' }))
  })
  const create = useMutation(api.results.create)
  const update = useMutation(api.results.update)
  const remove = useMutation(api.results.remove)
  const { save, state } = useSaving(async () => {
    const sets = rows.map(({ amount, kg }) => ({ amount: Number(amount), kg: kg === '' ? null : Number(kg) }))
    await (result ? update({ id: result.id, date, sets }) : create({ exerciseId: exercise.id, date, sets }))
    onDone()
  })

  const change = (key: number, part: Partial<Row>) =>
    setRows(rows.map((row) => (row.key === key ? { ...row, ...part } : row)))
  /** One more set, like the last one. */
  const addRow = () => setRows([...rows, { ...rows.at(-1)!, key: Math.max(...rows.map(({ key }) => key)) + 1 }])
  const Amount = QUANTITY_ICONS[exercise.measure]
  const Weight = QUANTITY_ICONS.kg
  const amountLabel = t(`client.quantities.${exercise.measure}`)

  return (
    <>
      <form
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <h3 className="text-xl font-bold md:text-2xl">{t(result ? 'client.changeResult' : 'client.newResult')}</h3>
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
        <div className="grid max-w-2xl grid-cols-[auto_minmax(0,1fr)_minmax(0,1.5fr)_auto] sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_auto] gap-x-2 gap-y-2 sm:gap-x-3">
          <div aria-hidden className="col-span-full grid grid-cols-subgrid items-end">
            <Amount className="col-start-2 size-5 md:size-6" />
            <Weight className="size-5 md:size-6" />
          </div>
          {rows.map(({ key, amount, kg }, index) => (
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
              <WithUnit unit="kg">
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
              <button
                type="button"
                aria-label={t('client.removeSet', { number: index + 1 })}
                disabled={rows.length === 1}
                onClick={() => setRows(rows.filter((row) => row.key !== key))}
                className="flex h-12 w-10 cursor-pointer items-center justify-center rounded-2xl focus-visible:outline-3 focus-visible:outline-action disabled:invisible"
              >
                <X aria-hidden className="size-5" />
              </button>
            </div>
          ))}
        </div>
        <p>{t('client.weightHint')}</p>
        {rows.length < MAX_SETS && (
          <Button look="quiet" className="self-start" onClick={addRow}>
            {t('client.addSet')}
          </Button>
        )}
        <SaveButtons state={state} onCancel={onDone} />
      </form>
      {result && (
        <Remove
          label={t('client.removeResult')}
          warning={t('client.removeResultWarning')}
          onRemove={async () => {
            await remove({ id: result.id })
            onDone()
          }}
        />
      )}
    </>
  )
}
