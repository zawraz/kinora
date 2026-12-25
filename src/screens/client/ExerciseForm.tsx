import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MAX_NOTE, MAX_SETS, MAX_TARGET, type AnyExercise, type Measure } from '../../../convex/model/trainings'
import { BodyMap } from '../../components/BodyMap'
import { Field } from '../../components/Field'
import { QuantityName } from '../../components/Quantity'
import { SaveButtons } from '../../components/SaveButtons'
import { fieldsOf, type PlanExercise } from '../../lib/library'
import { QUANTITY_ICONS } from '../../lib/quantityIcons'
import { useSaving } from '../../lib/useSaving'
import { INPUT } from '../../components/classes'
import { useSheetTop } from '../../lib/useSheetTop'

const MEASURES: readonly Measure[] = ['reps', 'seconds']

/**
 * What the coach asks for in an exercise of a plan. What the exercise is, its name and its body parts,
 * isn't changed here: the name is the sheet's title, and the body parts are only a picture.
 */
export function ExerciseForm({
  exercise,
  onSave,
  onCancel,
}: {
  exercise: PlanExercise
  onSave: (fields: AnyExercise) => Promise<void>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [sets, setSets] = useState(String(exercise.sets))
  const [measure, setMeasure] = useState<Measure>(exercise.measure)
  // Each measure keeps its own, so that 8–10 reps never turn into 8–10 seconds.
  const [targets, setTargets] = useState({ reps: '', seconds: '', [measure]: exercise.target })
  const target = targets[measure]
  const [weight, setWeight] = useState(exercise.weight ?? '')
  const [note, setNote] = useState(exercise.note)
  const { name, bodyParts, libraryId, ownId } = exercise
  const form = useSheetTop<HTMLFormElement>()
  const { save, state } = useSaving(() =>
    onSave(fieldsOf({ name, bodyParts, libraryId, ownId, sets: Number(sets), measure, target, weight, note })),
  )

  return (
    <form
      ref={form}
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <div className="grid grid-cols-2 gap-4 md:grid-cols-[1fr_2fr_2fr_3fr]">
        <Field
          label={t('client.sets')}
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_SETS}
          step={1}
          required
          value={sets}
          onChange={(event) => setSets(event.target.value)}
        />
        <Field
          label={t('client.target')}
          icon={QUANTITY_ICONS[measure]}
          unit={measure === 'seconds' ? t('workout.units.seconds') : undefined}
          placeholder={measure === 'reps' ? '6–10' : '30–45'}
          maxLength={MAX_TARGET}
          value={target}
          onChange={(event) => setTargets({ ...targets, [measure]: event.target.value })}
        />
        <Field
          label={t('client.weightTarget')}
          icon={QUANTITY_ICONS.kg}
          unit="kg"
          placeholder="60–70"
          maxLength={MAX_TARGET}
          value={weight}
          onChange={(event) => setWeight(event.target.value)}
        />
        <fieldset className="col-span-2 min-w-0 md:col-span-1">
          <legend className="pb-2 font-semibold md:text-xl">{t('client.measure')}</legend>
          <div className="grid min-h-14 grid-cols-2 gap-2">
            {MEASURES.map((each) => (
              <label
                key={each}
                className="relative flex cursor-pointer items-center justify-center rounded-2xl bg-quiet px-2 text-lg font-semibold has-checked:bg-ink has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-action"
              >
                <input
                  type="radio"
                  name="measure"
                  className="sr-only"
                  checked={measure === each}
                  onChange={() => setMeasure(each)}
                />
                <QuantityName quantity={each} />
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <label className="flex flex-col gap-2 font-semibold md:text-xl">
        {t('client.note')}
        <textarea
          rows={2}
          maxLength={MAX_NOTE}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className={`${INPUT} py-3 font-normal`}
        />
      </label>
      {bodyParts.length > 0 && (
        <div className="min-w-0">
          <p className="pb-3 font-semibold md:text-xl">{t('client.bodyParts')}</p>
          <div className="flex max-md:justify-center">
            <BodyMap
              label={`${t('client.bodyParts')}: ${bodyParts.map((part) => t(`bodyParts.${part}`)).join(', ')}`}
              fillOf={(part) => (bodyParts.includes(part) ? 'fill-action' : 'fill-white')}
              className="h-64 md:h-80"
            />
          </div>
        </div>
      )}
      <SaveButtons state={state} onCancel={onCancel} />
    </form>
  )
}
