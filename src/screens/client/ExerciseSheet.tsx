import { useMutation } from 'convex/react'
import { Pencil } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Id } from '../../../convex/_generated/dataModel'
import { api } from '../../../convex/_generated/api'
import type { Role } from '../../../convex/model/roles'
import { Button } from '../../components/Button'
import { ProgressChart } from '../../components/ProgressChart'
import { Fact, QuantityName, SetsDone } from '../../components/Quantity'
import { Remove } from '../../components/Remove'
import { Sheet } from '../../components/Sheet'
import { Warning } from '../../components/Warning'
import { currentLanguage } from '../../i18n'
import { followAdding, forgetFailed } from '../../lib/adding'
import { formatFullDay } from '../../lib/dates'
import { formatRatings, formatTarget, isTooHard, SCALE_NAMES, targetIn, useEffortScale } from '../../lib/effort'
import { fieldsFrom, fieldsOf, type PlanExercise } from '../../lib/library'
import {
  aimOf,
  changeOf,
  nameOf,
  pointsOf,
  quantitiesOf,
  weightOf,
  type Exercise,
  type Quantity,
  type Result,
} from '../../lib/progress'
import { QUANTITY_ICONS } from '../../lib/quantityIcons'
import { useGuide } from '../../lib/useGuide'
import { useWhileHere } from '../../lib/useWhileHere'
import { CoachRecordings } from './CoachRecordings'
import { Comments } from './Comments'
import { ExerciseForm } from './ExerciseForm'
import { Guide } from './Guide'
import { OwnExerciseForm } from './OwnExerciseForm'
import { PickExerciseSheet } from './PickExerciseSheet'
import { RecordingsSheet } from './RecordingsSheet'
import { ResultForm } from './ResultForm'

/**
 * Adds an exercise: the one picked is in the plan at once, and then the coach says how many sets and
 * reps it is for. Closed before it is there, it is still added, and the training says so meanwhile.
 */
export function NewExerciseSheet({ trainingId, onClose }: { trainingId: Id<'trainings'>; onClose: () => void }) {
  const { t } = useTranslation()
  const create = useMutation(api.exercises.create)
  const update = useMutation(api.exercises.update)
  const close = useWhileHere(onClose)
  const [added, setAdded] = useState<{ id: Id<'exercises'>; exercise: PlanExercise } | null>(null)
  const guide = useGuide(added?.exercise ?? {})
  // Here the picker says it.
  const forget = useWhileHere(() => forgetFailed(trainingId))
  return (
    <PickExerciseSheet
      title={added?.exercise.name ?? t('client.newExercise')}
      info={guide && { label: t('library.howTo'), content: <Guide {...guide} /> }}
      onPick={async (picked) => {
        const exercise = fieldsFrom(picked)
        try {
          const id = await followAdding(trainingId, picked.name, create({ trainingId, fields: fieldsOf(exercise) }))
          setAdded({ id, exercise })
        } catch (error) {
          forget()
          throw error
        }
      }}
      onClose={onClose}
      done={
        added && {
          message: t('client.added'),
          content: (
            <>
              <ExerciseForm
                exercise={added.exercise}
                onSave={(fields) => update({ id: added.id, fields })}
                onSaved={onClose}
                // It is in the plan already: leaving takes nothing back.
                cancelLabel={t('sheet.close')}
                onCancel={onClose}
              />
              <RemoveExercise id={added.id} onRemoved={close} />
            </>
          ),
        }
      }
    />
  )
}

/** Takes the exercise out of its training, after asking. `onRemoved` may come once this has left the screen. */
function RemoveExercise({ id, onRemoved }: { id: Id<'exercises'>; onRemoved: () => void }) {
  const { t } = useTranslation()
  const remove = useMutation(api.exercises.remove)
  return (
    <Remove
      label={t('client.removeExercise')}
      warning={t('client.removeExerciseWarning')}
      onRemove={async () => {
        await remove({ id })
        onRemoved()
      }}
    />
  )
}

type Mode = { kind: 'progress' } | { kind: 'exercise' } | { kind: 'own' } | { kind: 'result'; result?: Result }

/**
 * An exercise in detail: its graph, results and comments, with the forms that change them in the same
 * place. Only the coach can change the exercise itself. Without the exercise (`missing`) only what was
 * done is left. `onClose` may come once the exercise has left the plan, and this the screen.
 */
export function ExerciseSheet({
  trainingId,
  exercise,
  viewer,
  isPrepared = false,
  isRemoved = false,
  at,
  onClose,
}: {
  trainingId: Id<'trainings'>
  exercise: Exercise
  viewer: Role
  /** In a plan nobody follows yet there is only the exercise itself to change. */
  isPrepared?: boolean
  /** It leaves the plan once that is saved: there is nothing to change any more. */
  isRemoved?: boolean
  /** What it opens at, further down; the recordings are for the coach. */
  at?: 'recordings' | 'comments'
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [mode, setMode] = useState<Mode>({ kind: isPrepared && !exercise.missing ? 'exercise' : 'progress' })
  const [isWriting, setIsWriting] = useState(false)
  const [isAnswering, setIsAnswering] = useState(false)
  const [isFilming, setIsFilming] = useState(false)
  const guide = useGuide(exercise)
  const hasGuide = mode.kind === 'progress' || (isPrepared && mode.kind === 'exercise')
  const update = useMutation(api.exercises.update)
  const showProgress = () => setMode({ kind: 'progress' })
  const leaveOwn = () => setMode({ kind: isPrepared ? 'exercise' : 'progress' })
  const leaveForm = isPrepared ? onClose : showProgress
  // The comments and answers leave the screen, along with a half-written one.
  const change = (next: Mode) => {
    setIsWriting(false)
    setIsAnswering(false)
    setMode(next)
  }

  /** What is on the screen; null once the sheet is gone. */
  const shown = useRef<Mode | null>(null)
  useLayoutEffect(() => {
    shown.current = mode
    return () => {
      shown.current = null
    }
  }, [mode])
  // Another form may have been opened here since, which stays.
  const removed = () => {
    if (shown.current === null || shown.current === mode) onClose()
  }
  const removal = <RemoveExercise id={exercise.id} onRemoved={removed} />

  return (
    <>
      <Sheet
        title={nameOf(exercise, t)}
        info={hasGuide && guide ? { label: t('library.howTo'), content: <Guide {...guide} /> } : null}
        keepOpen={mode.kind !== 'progress' || isWriting || isAnswering}
        onClose={onClose}
      >
        {mode.kind === 'progress' && (
          <>
            <Progress
              exercise={exercise}
              viewer={viewer}
              canChange={viewer === 'coach' && !isRemoved}
              onChange={change}
              onRecordings={() => setIsFilming(true)}
            />
            {viewer === 'coach' && !isPrepared && (
              <CoachRecordings exerciseId={exercise.id} isFirst={at === 'recordings'} onWriting={setIsAnswering} />
            )}
            <Comments trainingId={trainingId} exerciseId={exercise.id} viewer={viewer} isFirst={at === 'comments'} onWriting={setIsWriting} />
            {exercise.missing && viewer === 'coach' && !isRemoved && removal}
          </>
        )}
        {mode.kind === 'result' && <ResultForm exercise={exercise} result={mode.result} onDone={showProgress} />}
        {mode.kind === 'own' && exercise.ownId && (
          <OwnExerciseForm id={exercise.ownId} onSaved={leaveOwn} onCancel={leaveOwn} onRemoved={showProgress} />
        )}
        {mode.kind === 'exercise' && (
          <>
            {exercise.ownId && (
              <div className="flex flex-wrap items-center justify-between gap-4 slab bg-quiet p-5">
                <p className="flex-[1_1_16rem] text-lg">{t('own.everywhere')}</p>
                <Button className="flex-auto md:flex-none" onClick={() => setMode({ kind: 'own' })}>
                  {t('own.change')}
                </Button>
              </div>
            )}
            <ExerciseForm
              exercise={exercise}
              onSave={(fields) => update({ id: exercise.id, fields })}
              onSaved={leaveForm}
              onCancel={leaveForm}
            />
            {removal}
          </>
        )}
      </Sheet>
      {/* Over this sheet, so that a half-written comment stays. */}
      {isFilming && (
        <RecordingsSheet
          exerciseId={exercise.id}
          name={nameOf(exercise, t)}
          canSend={!exercise.missing}
          onClose={() => setIsFilming(false)}
        />
      )}
    </>
  )
}

/** What the coach asks for, in a line: the sets and reps, the weight and the effort. */
function Target({ exercise }: { exercise: Exercise }) {
  const { t } = useTranslation()
  const scale = useEffortScale()
  const { sets, measure } = exercise
  const weight = weightOf(exercise)
  const effort = targetIn(exercise, scale)
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-lg font-semibold md:text-xl">
      <Fact icon={QUANTITY_ICONS[measure]} label={t(measure === 'seconds' ? 'workout.aimTimed' : 'workout.aim')}>
        {sets} × {aimOf(exercise, t(`client.measures.${measure}`))}
      </Fact>
      {weight && (
        <Fact icon={QUANTITY_ICONS.kg} label={t('workout.weight')}>
          {weight}
        </Fact>
      )}
      {effort && (
        <strong className="font-sans font-bold whitespace-nowrap">
          {SCALE_NAMES[scale]} {formatTarget(effort, scale, currentLanguage())}
        </strong>
      )}
    </p>
  )
}

/** How hard the sets of a result were; the coach is told when one was harder than they asked for. */
function Ratings({ sets, exercise, viewer }: { sets: Result['sets']; exercise: Exercise; viewer: Role }) {
  const { t } = useTranslation()
  const scale = useEffortScale()
  const ratings = formatRatings(sets, scale, currentLanguage())
  if (!ratings) return null
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 pt-0.5">
      <strong className="font-semibold">{ratings}</strong>
      {viewer === 'coach' && isTooHard(sets, targetIn(exercise, scale)) && (
        <span className="flex items-center gap-1.5">
          <Warning className="size-5" />
          {t(`effort.missed.${scale}`)}
        </span>
      )}
    </span>
  )
}

function Progress({
  exercise,
  viewer,
  canChange,
  onChange,
  onRecordings,
}: {
  exercise: Exercise
  viewer: Role
  /** Whether the exercise itself can be changed here. */
  canChange: boolean
  onChange: (mode: Mode) => void
  /** Opens the client's own recordings. */
  onRecordings: () => void
}) {
  const { t } = useTranslation()
  const { results, measure, note, missing } = exercise
  const quantities = quantitiesOf(exercise)
  const [chosen, setChosen] = useState<Quantity | null>(null)
  // The last result with a weight can be deleted while the weight graph is chosen.
  const quantity = quantities.find((each) => each === chosen) ?? quantities[0]!
  const language = currentLanguage()
  const points = pointsOf(results, quantity)
  const change = changeOf(points, quantity, language)
  const progress = change && (change.from === null ? change.to : t('client.change', { from: change.from, to: change.to }))
  // The coach has them in the sheet itself.
  const recordings = viewer === 'client' && (
    <Button look="quiet" className="flex-auto md:flex-none" onClick={onRecordings}>
      {t('recordings.title')}
    </Button>
  )

  return (
    <>
      {missing ? (
        <>
          <p className="text-lg md:text-xl">{t(`client.missingText.${missing}`)}</p>
          {recordings && <div className="flex">{recordings}</div>}
        </>
      ) : (
        <>
          <Target exercise={exercise} />
          {note && <p className="text-lg wrap-anywhere md:text-xl">{note}</p>}
          <div className="flex flex-wrap gap-3">
            <Button look="action" className="flex-auto md:flex-none" onClick={() => onChange({ kind: 'result' })}>
              {t('client.addResult')}
            </Button>
            {canChange && (
              <Button look="quiet" className="flex-auto md:flex-none" onClick={() => onChange({ kind: 'exercise' })}>
                {t('client.changeExercise')}
              </Button>
            )}
            {recordings}
          </div>
        </>
      )}
      {progress ? (
        <div className="grid gap-8 md:grid-cols-[3fr_2fr] md:gap-10">
          <section className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="relative flex items-center gap-2 text-xl font-bold md:text-2xl">
                <QuantityName quantity={quantity} />
                <span className="min-w-0 first-letter:uppercase">{progress}</span>
              </h3>
              {quantities.length > 1 && (
                <div role="group" aria-label={t('client.graphOf')} className="flex gap-1 rounded-2xl bg-quiet p-1">
                  {quantities.map((each) => (
                    <button
                      key={each}
                      type="button"
                      aria-pressed={each === quantity}
                      onClick={() => setChosen(each)}
                      className="relative flex min-h-11 cursor-pointer items-center justify-center rounded-xl px-4 font-semibold focus-visible:outline-3 focus-visible:outline-action aria-pressed:bg-ink aria-pressed:text-white md:text-lg"
                    >
                      <QuantityName quantity={each} />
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
                      <strong className="block text-lg leading-snug">
                        <SetsDone sets={result.sets} measure={measure} />
                      </strong>
                      {formatFullDay(result.date, language)}
                      <Ratings sets={result.sets} exercise={exercise} viewer={viewer} />
                    </span>
                    <Pencil role="img" aria-label={t('client.changeResult')} className="size-5 flex-none" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : (
        !missing && <p className="slab bg-quiet p-6 text-lg md:text-xl">{t('client.noResultsYet')}</p>
      )}
    </>
  )
}
