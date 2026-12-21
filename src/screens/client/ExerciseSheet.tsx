import { useMutation } from 'convex/react'
import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Id } from '../../../convex/_generated/dataModel'
import { api } from '../../../convex/_generated/api'
import type { Role } from '../../../convex/model/roles'
import type { ExerciseFields } from '../../../convex/model/trainings'
import { Button } from '../../components/Button'
import { ProgressChart } from '../../components/ProgressChart'
import { Remove } from '../../components/Remove'
import { Sheet } from '../../components/Sheet'
import { currentLanguage } from '../../i18n'
import { formatFullDay } from '../../lib/dates'
import { fieldsFrom, type Search } from '../../lib/library'
import { changeOf, formatSets, pointsOf, quantitiesOf, type Exercise, type Quantity, type Result } from '../../lib/progress'
import { Comments } from './Comments'
import { ExerciseForm } from './ExerciseForm'
import { Guide } from './Guide'
import { LibraryPicker } from './LibraryPicker'
import { ResultForm } from './ResultForm'

/** Adds an exercise: picked from the library or typed, then completed in the form. */
export function NewExerciseSheet({ trainingId, onClose }: { trainingId: Id<'trainings'>; onClose: () => void }) {
  const { t } = useTranslation()
  const create = useMutation(api.exercises.create)
  const [search, setSearch] = useState<Search>({ text: '' })
  const [initial, setInitial] = useState<Partial<ExerciseFields> | null>(null)
  return (
    <Sheet title={t('client.newExercise')} keepOpen onClose={onClose}>
      {initial ? (
        <>
          <ExerciseForm
            initial={initial}
            onSave={async (fields) => {
              await create({ trainingId, fields })
              onClose()
            }}
            // Back to the same search, to pick another one.
            onCancel={() => setInitial(null)}
          />
          {initial.libraryId && <Guide libraryId={initial.libraryId} />}
        </>
      ) : (
        <LibraryPicker
          search={search}
          onSearch={setSearch}
          onPick={(exercise) => setInitial(fieldsFrom(exercise))}
          onType={() => setInitial({})}
        />
      )}
    </Sheet>
  )
}

type Mode = { kind: 'progress' } | { kind: 'exercise' } | { kind: 'result'; result?: Result }

/**
 * An exercise in detail: its graph, results and comments, with the forms that change them in the same
 * place. Only the coach can change the exercise itself.
 */
export function ExerciseSheet({
  trainingId,
  exercise,
  viewer,
  onClose,
}: {
  trainingId: Id<'trainings'>
  exercise: Exercise
  viewer: Role
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [mode, setMode] = useState<Mode>({ kind: 'progress' })
  const [isWriting, setIsWriting] = useState(false)
  const update = useMutation(api.exercises.update)
  const remove = useMutation(api.exercises.remove)
  const showProgress = () => setMode({ kind: 'progress' })
  // The comments leave the screen, along with a half-written one.
  const change = (next: Mode) => {
    setIsWriting(false)
    setMode(next)
  }

  return (
    <Sheet title={exercise.name} keepOpen={mode.kind !== 'progress' || isWriting} onClose={onClose}>
      {mode.kind === 'progress' && (
        <>
          <Progress exercise={exercise} viewer={viewer} onChange={change} />
          <Comments trainingId={trainingId} exerciseId={exercise.id} viewer={viewer} onWriting={setIsWriting} />
          {exercise.libraryId && <Guide libraryId={exercise.libraryId} />}
        </>
      )}
      {mode.kind === 'result' && <ResultForm exercise={exercise} result={mode.result} onDone={showProgress} />}
      {mode.kind === 'exercise' && (
        <>
          <ExerciseForm
            initial={exercise}
            onSave={async (fields) => {
              await update({ id: exercise.id, fields })
              showProgress()
            }}
            onCancel={showProgress}
          />
          <Remove
            label={t('client.removeExercise')}
            warning={t('client.removeExerciseWarning')}
            onRemove={async () => {
              await remove({ id: exercise.id })
              onClose()
            }}
          />
        </>
      )}
    </Sheet>
  )
}

function Progress({
  exercise,
  viewer,
  onChange,
}: {
  exercise: Exercise
  viewer: Role
  onChange: (mode: Mode) => void
}) {
  const { t } = useTranslation()
  const { results, measure, note } = exercise
  const quantities = quantitiesOf(exercise)
  const [chosen, setChosen] = useState<Quantity | null>(null)
  // The last result with a weight can be deleted while the weight graph is chosen.
  const quantity = quantities.find((each) => each === chosen) ?? quantities[0]!
  const language = currentLanguage()
  const points = pointsOf(results, quantity)
  const change = changeOf(points, quantity, language)
  const progress = change && (change.from === null ? change.to : t('client.change', { from: change.from, to: change.to }))

  return (
    <>
      {note && <p className="text-lg wrap-anywhere md:text-xl">{note}</p>}
      <div className="flex flex-wrap gap-3">
        <Button look="action" className="flex-auto md:flex-none" onClick={() => onChange({ kind: 'result' })}>
          {t('client.addResult')}
        </Button>
        {viewer === 'coach' && (
          <Button look="quiet" className="flex-auto md:flex-none" onClick={() => onChange({ kind: 'exercise' })}>
            {t('client.changeExercise')}
          </Button>
        )}
      </div>
      {progress ? (
        <div className="grid gap-8 md:grid-cols-[3fr_2fr] md:gap-10">
          <section className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-xl font-bold md:text-2xl">
                {t(`client.quantities.${quantity}`)}: {progress}
              </h3>
              {quantities.length > 1 && (
                <div role="group" aria-label={t('client.graphOf')} className="flex gap-1 rounded-2xl bg-quiet p-1">
                  {quantities.map((each) => (
                    <button
                      key={each}
                      type="button"
                      aria-pressed={each === quantity}
                      onClick={() => setChosen(each)}
                      className="min-h-11 cursor-pointer rounded-xl px-4 font-semibold focus-visible:outline-3 focus-visible:outline-action aria-pressed:bg-ink aria-pressed:text-white md:text-lg"
                    >
                      {t(`client.quantities.${each}`)}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <ProgressChart
              // The other quantity has its own points.
              key={quantity}
              points={points}
              measure={measure}
              label={`${t(`client.quantities.${quantity}`)}: ${progress}`}
              className="h-56 md:h-80"
            />
            <p>{t('client.bestSet')}</p>
          </section>
          <section className="flex min-w-0 flex-col gap-3">
            <h3 className="text-xl font-bold md:text-2xl">{t('client.results')}</h3>
            <ul className="flex flex-col gap-2 md:-m-1 md:max-h-104 md:overflow-y-auto md:p-1">
              {results.toReversed().map((result) => (
                <li key={result.id}>
                  <button
                    type="button"
                    onClick={() => onChange({ kind: 'result', result })}
                    className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 rounded-2xl bg-quiet px-4 py-2 text-left focus-visible:outline-3 focus-visible:outline-action"
                  >
                    <span className="min-w-0">
                      <strong className="block text-lg leading-snug">{formatSets(result.sets, measure, language)}</strong>
                      {formatFullDay(result.date, language)}
                    </span>
                    <Pencil role="img" aria-label={t('client.changeResult')} className="size-5 flex-none" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : (
        <p className="rounded-3xl bg-quiet p-6 text-lg md:text-xl">{t('client.noResultsYet')}</p>
      )}
    </>
  )
}
