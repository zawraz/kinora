import { Check } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { UNITS, type TestFields as Fields, type Unit } from '../../../convex/model/ownTests'
import { MAX_HOW, QUANTITIES, type Quantity } from '../../../convex/model/tests'
import { MAX_NAME } from '../../../convex/model/trainings'
import { INPUT } from '../../components/classes'
import { Field } from '../../components/Field'
import { Moving } from '../../components/Moving'
import { TEST_ICONS } from '../../lib/quantityIcons'
import { betterChoices, withMeasures, withUnit } from '../../lib/tests'

/** What a coach's own test and a client's copy both have: a name, how to do it, what it measures, and when it got better. */
export function TestFields({ fields, onChange }: { fields: Fields; onChange: (fields: Fields) => void }) {
  const { t } = useTranslation()
  const id = useId()
  const { name, how, measures, decides } = fields
  const choices = betterChoices(measures, t)
  const keyOf = ({ what, isLessBetter }: Fields['decides']) => `${what}.${isLessBetter}`
  const set = (what: Quantity, unit: Unit | undefined) =>
    onChange(withMeasures(fields, [...measures.filter((each) => each.what !== what), { what, ...(unit && { unit }) }]))
  return (
    <>
      <Field
        label={t('tests.name')}
        value={name}
        onChange={(event) => onChange({ ...fields, name: event.target.value })}
        required
        pattern=".*\S.*"
        maxLength={MAX_NAME}
      />
      <div className="flex min-w-0 flex-col gap-2">
        <label htmlFor={`${id}-how`} className="font-semibold md:text-xl">
          {t('tests.how')}
        </label>
        <textarea
          id={`${id}-how`}
          rows={3}
          required
          maxLength={MAX_HOW}
          value={how}
          onChange={(event) => onChange({ ...fields, how: event.target.value })}
          className={`${INPUT} py-3`}
        />
      </div>
      <div role="group" aria-label={t('tests.measures')} className="@container flex min-w-0 flex-col gap-2">
        <span aria-hidden className="font-semibold md:text-xl">
          {t('tests.measures')}
        </span>
        {/* In two columns only where the longest names have room. */}
        <div className="grid gap-2 @min-[36rem]:grid-cols-2">
          {QUANTITIES.map((what) => {
            const ticked = measures.find((each) => each.what === what)
            return (
              <Measure
                key={what}
                what={what}
                isTicked={!!ticked}
                unit={ticked?.unit}
                onTick={() =>
                  ticked ? onChange(withMeasures(fields, measures.filter((each) => each !== ticked))) : set(what, UNITS[what]?.[0])
                }
                onUnit={(unit) => set(what, unit)}
              />
            )
          })}
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <label htmlFor={`${id}-better`} className="font-semibold md:text-xl">
          {t('tests.betterWhen')}
        </label>
        <select
          id={`${id}-better`}
          disabled={choices.length === 0}
          value={choices.length === 0 ? '' : keyOf(decides)}
          onChange={(event) => {
            const chosen = choices.find((choice) => keyOf(choice) === event.target.value)
            if (chosen) onChange({ ...fields, decides: { what: chosen.what, isLessBetter: chosen.isLessBetter } })
          }}
          className={`${INPUT} cursor-pointer disabled:cursor-default disabled:opacity-60`}
        >
          {choices.length === 0 && <option value="">–</option>}
          {choices.map((choice) => (
            <option key={keyOf(choice)} value={keyOf(choice)}>
              {choice.text}
            </option>
          ))}
        </select>
      </div>
    </>
  )
}

/** One thing to tick, with its unit beside it when there is one to choose. */
function Measure({
  what,
  isTicked,
  unit,
  onTick,
  onUnit,
}: {
  what: Quantity
  isTicked: boolean
  unit: Unit | undefined
  onTick: () => void
  onUnit: (unit: Unit) => void
}) {
  const { t } = useTranslation()
  const Icon = TEST_ICONS[what]
  const name = withUnit(what, t)
  const units = UNITS[what]
  return (
    <Moving className="flex min-w-0 gap-2">
      <button
        type="button"
        aria-pressed={isTicked}
        onClick={onTick}
        className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-3 bg-quiet px-4 text-left font-semibold wrap-anywhere focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action aria-pressed:bg-ink aria-pressed:text-white max-[24rem]:gap-2 max-[24rem]:px-2.5 md:text-lg"
      >
        <Icon aria-hidden className="size-6 flex-none" />
        <span className="min-w-0 flex-1">{name}</span>
        {isTicked && <Check aria-hidden strokeWidth={3} className="size-5 flex-none" />}
      </button>
      {isTicked && units && (
        <select
          aria-label={t('tests.unit', { what: name })}
          value={unit}
          onChange={(event) => onUnit(event.target.value as Unit)}
          className={`${INPUT} w-24! flex-none cursor-pointer px-3! max-[24rem]:w-20! max-[24rem]:px-1.5!`}
        >
          {units.map((each) => (
            <option key={each} value={each}>
              {each}
            </option>
          ))}
        </select>
      )}
    </Moving>
  )
}
