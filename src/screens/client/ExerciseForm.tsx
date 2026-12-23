import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BODY_PARTS, type BodyPart } from '../../../convex/model/bodyParts'
import { MAX_NAME, MAX_NOTE, MAX_SETS, MAX_TARGET, type AnyExercise, type Measure } from '../../../convex/model/trainings'
import { BodyMap } from '../../components/BodyMap'
import { Field } from '../../components/Field'
import { QuantityName } from '../../components/Quantity'
import { SaveButtons } from '../../components/SaveButtons'
import type { ExerciseStart } from '../../lib/library'
import { QUANTITY_ICONS } from '../../lib/quantityIcons'
import { useSaving } from '../../lib/useSaving'
import { INPUT } from '../../components/classes'
import { useSheetTop } from '../../lib/useSheetTop'

const MEASURES: readonly Measure[] = ['reps', 'seconds']

/**
 * What the coach writes about an exercise, starting from what is known. Body parts are optional. One
 * of the coach's own has its name and body parts in one place for every plan, so not here.
 */
export function ExerciseForm({
  initial = {},
  onSave,
  onCancel,
}: {
  initial?: ExerciseStart
  onSave: (fields: AnyExercise) => Promise<void>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(initial.name ?? '')
  const [sets, setSets] = useState(String(initial.sets ?? 3))
  const [measure, setMeasure] = useState<Measure>(initial.measure ?? 'reps')
  // Each measure keeps its own, so that 8–10 reps never turn into 8–10 seconds.
  const [targets, setTargets] = useState({ reps: '', seconds: '', [measure]: initial.target ?? '' })
  const target = targets[measure]
  const [weight, setWeight] = useState(initial.weight ?? '')
  const [note, setNote] = useState(initial.note ?? '')
  const [bodyParts, setBodyParts] = useState<BodyPart[]>(initial.bodyParts ?? [])
  const { libraryId, ownId } = initial
  const form = useSheetTop<HTMLFormElement>()
  const { save, state } = useSaving(() => {
    const plan = { sets: Number(sets), measure, target, weight, note }
    return onSave(ownId ? { ...plan, ownId } : { ...plan, name, bodyParts, libraryId })
  })

  const toggle = (part: BodyPart) =>
    setBodyParts(bodyParts.includes(part) ? bodyParts.filter((each) => each !== part) : [...bodyParts, part])

  return (
    <form
      ref={form}
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      {!ownId && (
        <Field
          label={t('client.exerciseName')}
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          pattern=".*\S.*"
          maxLength={MAX_NAME}
          autoFocus={!initial.name}
        />
      )}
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
      {!ownId && (
        <fieldset className="min-w-0">
          <legend className="pb-3 font-semibold md:text-xl">{t('client.bodyParts')}</legend>
          <div className="flex flex-col items-center gap-6 md:flex-row">
            <BodyMap
              fillOf={(part) => (bodyParts.includes(part) ? 'fill-action' : 'fill-white')}
              onToggle={toggle}
              className="h-64 md:h-80"
            />
            <div className="flex flex-1 flex-wrap gap-2">
              {BODY_PARTS.map((part) => (
                <button
                  key={part}
                  type="button"
                  aria-pressed={bodyParts.includes(part)}
                  onClick={() => toggle(part)}
                  className="min-h-11 cursor-pointer rounded-xl bg-quiet px-4 font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action aria-pressed:bg-action aria-pressed:text-white"
                >
                  {t(`bodyParts.${part}`)}
                </button>
              ))}
            </div>
          </div>
        </fieldset>
      )}
      <SaveButtons state={state} onCancel={onCancel} />
    </form>
  )
}
